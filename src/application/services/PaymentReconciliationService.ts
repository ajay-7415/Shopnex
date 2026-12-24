import { randomUUID } from 'crypto';
import { inject, injectable } from 'tsyringe';
import {
  IPaymentMismatch,
  IReconciliationRun,
  PaymentMismatchFinding,
} from '../../domain/entities/PaymentMismatch';
import { findPaymentMismatches } from '../../domain/services/paymentReconciliation';
import { AppError, ValidationError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';
import { IPaymentLedger } from '../interfaces/IPaymentLedger';
import {
  IPaymentReconciliationRepository,
  MismatchQuery,
  RecordedCheckout,
} from '../interfaces/IPaymentReconciliationRepository';

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
/** Webhooks normally arrive within seconds. A younger change may still be on its way. */
const SETTLE_MS = 15 * MINUTE_MS;
const MAX_PERIOD_MS = 7 * 24 * HOUR_MS;
const BATCH_SIZE = 100;

export interface ReconciliationPeriod {
  from: Date;
  to: Date;
}

/**
 * Compares payments and orders with Stripe and reports where they disagree. It only reads
 * both sides: whether to refund, capture or correct something is for a person to decide.
 */
@injectable()
export class PaymentReconciliationService {
  constructor(
    @inject('IPaymentLedger') private readonly ledger: IPaymentLedger,
    @inject('IPaymentReconciliationRepository')
    private readonly repository: IPaymentReconciliationRepository,
  ) {}

  /** Runs once per interval, however many instances call it. Returns null for the others. */
  async runScheduled(
    intervalMinutes: number,
    lookbackHours: number,
    signal?: AbortSignal,
  ): Promise<IReconciliationRun | null> {
    const intervalMs = intervalMinutes * MINUTE_MS;
    const slot = new Date(Math.floor(Date.now() / intervalMs) * intervalMs);
    const run = this.createRun(`schedule:${slot.toISOString()}`, 'schedule', {
      from: new Date(slot.getTime() - lookbackHours * HOUR_MS),
      to: new Date(),
    });
    return (await this.repository.startRun(run)) ? this.compare(run, signal) : null;
  }

  async runForPeriod({ from, to }: ReconciliationPeriod): Promise<IReconciliationRun> {
    if (from >= to) throw new ValidationError('The period must start before it ends');
    if (to.getTime() - from.getTime() > MAX_PERIOD_MS) {
      throw new ValidationError('The period can be at most 7 days long');
    }
    const run = this.createRun(`admin:${randomUUID()}`, 'admin', { from, to });
    await this.repository.startRun(run);
    return this.compare(run);
  }

  async getReport(query: MismatchQuery): Promise<{
    lastRun: IReconciliationRun | null;
    mismatches: IPaymentMismatch[];
    total: number;
  }> {
    const [lastRun, found] = await Promise.all([
      this.repository.findLastRun(),
      this.repository.search(query),
    ]);
    return { lastRun, ...found };
  }

  private createRun(
    id: string,
    trigger: IReconciliationRun['trigger'],
    period: ReconciliationPeriod,
  ): IReconciliationRun {
    return {
      id,
      trigger,
      status: 'RUNNING',
      ...period,
      startedAt: new Date(),
      finishedAt: null,
      checked: 0,
      open: 0,
      error: null,
    };
  }

  private async compare(
    run: IReconciliationRun,
    signal?: AbortSignal,
  ): Promise<IReconciliationRun> {
    try {
      const { checked, added } = await this.compareAll(run, signal);
      const open = await this.repository.countOpen();
      if (added > 0) {
        logger.error({ runId: run.id, added, open }, 'Payments and Stripe disagree');
      }
      return await this.repository.finishRun(run.id, {
        status: 'COMPLETED',
        finishedAt: new Date(),
        checked,
        open,
        error: null,
      });
    } catch (error) {
      logger.error({ err: error, runId: run.id }, 'Payment reconciliation failed');
      await this.repository.finishRun(run.id, {
        status: 'FAILED',
        finishedAt: new Date(),
        checked: 0,
        open: await this.repository.countOpen(),
        error: error instanceof Error ? error.message : String(error),
      });
      if (error instanceof AppError) throw error;
      throw new AppError('Payments could not be compared with Stripe', 502, 'STRIPE_UNAVAILABLE');
    }
  }

  private async compareAll(run: IReconciliationRun, signal?: AbortSignal) {
    const compared = new Set<string>();
    let added = 0;
    const check = async (checkout: RecordedCheckout) => {
      compared.add(checkout.sessionId);
      const findings = await this.lookAgain(checkout, signal);
      if (findings) added += await this.repository.report(findings, new Date());
      return findings;
    };

    for await (const page of this.ledger.listCreatedBetween(run.from, run.to, signal)) {
      const records = await this.repository.findShopRecords(page.map(({ orderId }) => orderId));
      for (const [index, payment] of page.entries()) {
        compared.add(payment.sessionId);
        if (findPaymentMismatches(payment, records[index]).length > 0) await check(payment);
      }
    }

    // Payments that the shop recorded, but that were not in Stripe's list.
    for await (const checkout of this.repository.findPaidCheckouts(run.from, run.to)) {
      if (!compared.has(checkout.sessionId)) await check(checkout);
    }

    // Older mismatches, wherever they are, are closed once they are gone.
    let afterId: string | undefined;
    for (;;) {
      const open = await this.repository.findOpenNotSeenSince(run.startedAt, BATCH_SIZE, afterId);
      for (const { id, type, stripeSessionId: sessionId, orderId } of open) {
        const findings = await check({ sessionId, orderId });
        const isGone = findings && !findings.some((finding) => finding.type === type);
        if (isGone) await this.repository.resolve(id, new Date());
      }
      if (open.length < BATCH_SIZE) break;
      afterId = open[open.length - 1].id;
    }
    return { checked: compared.size, added };
  }

  /**
   * Compares one checkout with fresh data from both sides, because either may have changed
   * since it was read. Returns null when Stripe changed so recently that a webhook may
   * still be on its way.
   */
  private async lookAgain(
    { sessionId, orderId }: RecordedCheckout,
    signal?: AbortSignal,
  ): Promise<PaymentMismatchFinding[] | null> {
    // The shop first: anything that happens after this shows up as a recent change in Stripe.
    const [record] = await this.repository.findShopRecords([orderId]);
    const payment = await this.ledger.find(sessionId, signal);
    if (payment?.changedAt && payment.changedAt.getTime() > Date.now() - SETTLE_MS) return null;

    const missing = { paymentIntentId: null, isPaid: false, amount: 0, refunded: 0 };
    return findPaymentMismatches(payment ?? { sessionId, orderId, ...missing }, record);
  }
}
