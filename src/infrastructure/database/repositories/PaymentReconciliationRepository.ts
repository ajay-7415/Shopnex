import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import {
  IPaymentReconciliationRepository,
  MismatchQuery,
  RecordedCheckout,
} from '../../../application/interfaces/IPaymentReconciliationRepository';
import {
  IReconciliationRun,
  PaymentMismatchFinding,
} from '../../../domain/entities/PaymentMismatch';
import { PaymentStatus } from '../../../domain/enums/PaymentStatus';
import { ShopRecord } from '../../../domain/services/paymentReconciliation';
import { OrderModel } from '../models/OrderModel';
import { PaymentModel } from '../models/PaymentModel';
import {
  MismatchDocument,
  PaymentMismatchModel,
  ReconciliationRunDocument,
  ReconciliationRunModel,
} from '../models/PaymentReconciliationModels';

function toEntity<T extends { _id: string }>({
  _id,
  ...fields
}: T): Omit<T, '_id'> & { id: string } {
  return { id: _id, ...fields };
}

const mismatchId = ({ type, stripeSessionId }: PaymentMismatchFinding) =>
  `${type}:${stripeSessionId}`;

/** Reads orders and payments, and writes nothing but the results of comparing them. */
@injectable()
export class PaymentReconciliationRepository implements IPaymentReconciliationRepository {
  async findShopRecords(orderIds: readonly string[]): Promise<ShopRecord[]> {
    // Stripe metadata is only text. An id that cannot exist has no records.
    const ids = orderIds.filter((id) => mongoose.isObjectIdOrHexString(id));
    const [orders, payments] = await Promise.all([
      OrderModel.find({ _id: { $in: ids } })
        .select('orderStatus paymentStatus')
        .lean(),
      PaymentModel.find({ orderId: { $in: ids } })
        .select('orderId status amount refundAmount stripeSessionId')
        .lean(),
    ]);
    const orderById = new Map(orders.map((order) => [String(order._id), order]));
    const paymentByOrder = new Map(payments.map((payment) => [String(payment.orderId), payment]));
    return orderIds.map((id) => ({
      order: orderById.get(id) ?? null,
      payment: paymentByOrder.get(id) ?? null,
    }));
  }

  async *findPaidCheckouts(from: Date, to: Date): AsyncIterable<RecordedCheckout> {
    const payments = PaymentModel.find({
      createdAt: { $gte: from, $lt: to },
      status: { $in: [PaymentStatus.PAID, PaymentStatus.REFUNDED] },
      stripeSessionId: { $ne: null },
    })
      .select('orderId stripeSessionId')
      .lean()
      .cursor();
    for await (const { orderId, stripeSessionId } of payments) {
      yield { orderId: String(orderId), sessionId: String(stripeSessionId) };
    }
  }

  async startRun({ id, ...run }: IReconciliationRun): Promise<boolean> {
    const { upsertedCount } = await ReconciliationRunModel.updateOne(
      { _id: id },
      { $setOnInsert: run },
      { upsert: true },
    );
    return upsertedCount === 1;
  }

  async finishRun(
    id: string,
    { error, ...result }: Parameters<IPaymentReconciliationRepository['finishRun']>[1],
  ): Promise<IReconciliationRun> {
    const run = await ReconciliationRunModel.findOneAndUpdate(
      { _id: id },
      { $set: { ...result, error: error && error.slice(0, 500) } },
      { returnDocument: 'after' },
    ).lean<ReconciliationRunDocument>();
    if (!run) throw new Error(`Reconciliation run ${id} does not exist`);
    return toEntity(run);
  }

  async findLastRun(): Promise<IReconciliationRun | null> {
    const run = await ReconciliationRunModel.findOne()
      .sort({ startedAt: -1 })
      .lean<ReconciliationRunDocument>();
    return run && toEntity(run);
  }

  async report(findings: readonly PaymentMismatchFinding[], seenAt: Date): Promise<number> {
    if (findings.length === 0) return 0;
    const { upsertedCount } = await PaymentMismatchModel.bulkWrite(
      findings.map((finding) => ({
        updateOne: {
          filter: { _id: mismatchId(finding) },
          update: {
            $set: { ...finding, lastSeenAt: seenAt, resolvedAt: null },
            $setOnInsert: { firstSeenAt: seenAt },
          },
          upsert: true,
        },
      })),
    );
    return upsertedCount;
  }

  async findOpenNotSeenSince(time: Date, limit: number, afterId?: string) {
    const open = await PaymentMismatchModel.find({
      resolvedAt: null,
      lastSeenAt: { $lt: time },
      ...(afterId ? { _id: { $gt: afterId } } : {}),
    })
      .sort({ _id: 1 })
      .limit(limit)
      .select('type stripeSessionId orderId')
      .lean<MismatchDocument[]>();
    return open.map(({ _id, type, stripeSessionId, orderId }) => ({
      id: _id,
      type,
      stripeSessionId,
      orderId,
    }));
  }

  async resolve(id: string, resolvedAt: Date): Promise<void> {
    await PaymentMismatchModel.updateOne({ _id: id }, { $set: { resolvedAt } });
  }

  async countOpen(): Promise<number> {
    return PaymentMismatchModel.countDocuments({ resolvedAt: null });
  }

  async search({ isOpen, type, page, limit }: MismatchQuery) {
    const filter = {
      resolvedAt: isOpen ? null : { $ne: null },
      ...(type ? { type } : {}),
    };
    const [documents, total] = await Promise.all([
      PaymentMismatchModel.find(filter)
        .sort({ firstSeenAt: -1, _id: 1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean<MismatchDocument[]>(),
      PaymentMismatchModel.countDocuments(filter),
    ]);
    return { mismatches: documents.map(toEntity), total };
  }
}
