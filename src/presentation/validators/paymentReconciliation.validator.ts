import { z } from 'zod';
import { PaymentMismatchType } from '../../domain/entities/PaymentMismatch';

export const paymentReconciliationReportSchema = z.object({
  query: z.object({
    status: z.enum(['open', 'resolved']).optional(),
    type: z.nativeEnum(PaymentMismatchType).optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});

export const runPaymentReconciliationSchema = z.object({
  body: z.object({
    from: z.string().datetime({ offset: true }),
    to: z.string().datetime({ offset: true }),
  }),
});
