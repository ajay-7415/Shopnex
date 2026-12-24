import { Router } from 'express';
import { container } from 'tsyringe';
import { PaymentReconciliationController } from '../../controllers/PaymentReconciliationController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  paymentReconciliationReportSchema,
  runPaymentReconciliationSchema,
} from '../../validators/paymentReconciliation.validator';
import { UserRole } from '../../../domain/enums/UserRole';
import { asyncHandler } from '../../../shared/utils';

const paymentReconciliationRouter = Router();
const getController = () => container.resolve(PaymentReconciliationController);

paymentReconciliationRouter.use(authenticate, authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN));

paymentReconciliationRouter.get(
  '/',
  validate(paymentReconciliationReportSchema),
  asyncHandler((req, res) => getController().getReport(req, res)),
);
paymentReconciliationRouter.post(
  '/runs',
  validate(runPaymentReconciliationSchema),
  asyncHandler((req, res) => getController().run(req, res)),
);

export { paymentReconciliationRouter };
