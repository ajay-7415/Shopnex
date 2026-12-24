import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { PaymentReconciliationService } from '../../application/services/PaymentReconciliationService';
import { PaymentMismatchType } from '../../domain/entities/PaymentMismatch';
import { sendPaginatedSuccess, sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class PaymentReconciliationController {
  constructor(
    @inject(PaymentReconciliationService)
    private readonly reconciliation: PaymentReconciliationService,
  ) {}

  getReport = async (req: Request, res: Response): Promise<void> => {
    const query = req.query as Record<string, string | undefined>;
    const page = Number(query.page ?? 1);
    const limit = Number(query.limit ?? 20);
    const { lastRun, mismatches, total } = await this.reconciliation.getReport({
      isOpen: query.status !== 'resolved',
      type: query.type as PaymentMismatchType | undefined,
      page,
      limit,
    });
    sendPaginatedSuccess(
      res,
      { lastRun, mismatches },
      { page, limit, total, totalPages: Math.ceil(total / limit) },
      'Payment reconciliation report retrieved',
    );
  };

  run = async (req: Request, res: Response): Promise<void> => {
    const { from, to } = req.body as { from: string; to: string };
    const run = await this.reconciliation.runForPeriod({ from: new Date(from), to: new Date(to) });
    sendSuccess(res, run, 'Payments compared with Stripe');
  };
}
