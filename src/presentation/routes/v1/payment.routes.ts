import { Router } from 'express';
import { container } from 'tsyringe';
import { PaymentController } from '../../controllers/PaymentController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  createCheckoutSessionSchema,
  refundPaymentSchema,
  getPaymentByIdSchema,
  getPaymentByOrderSchema,
} from '../../validators/payment.validator';
import { paymentRateLimiter, webhookRateLimiter } from '../../middleware/rateLimiter.middleware';
import { requireVerifiedEmail } from '../../middleware/verifiedEmail.middleware';
import { asyncHandler } from '../../../shared/utils';

const paymentRouter = Router();
const getController = () => container.resolve(PaymentController);

// Public webhook endpoint
paymentRouter.post(
  '/webhook',
  webhookRateLimiter,
  asyncHandler((req, res) => getController().handleWebhook(req, res)),
);

// Protected routes (Customer & Admin)
paymentRouter.post(
  '/checkout-session',
  authenticate,
  paymentRateLimiter,
  requireVerifiedEmail(),
  validate(createCheckoutSessionSchema),
  asyncHandler((req, res) => getController().createCheckoutSession(req, res)),
);

paymentRouter.post(
  '/:id/refund',
  authenticate,
  authorize(UserRole.ADMIN),
  validate(refundPaymentSchema),
  asyncHandler((req, res) => getController().processRefund(req, res)),
);

paymentRouter.get(
  '/order/:orderId',
  authenticate,
  validate(getPaymentByOrderSchema),
  asyncHandler((req, res) => getController().getPaymentByOrderId(req, res)),
);

paymentRouter.get(
  '/:id',
  authenticate,
  validate(getPaymentByIdSchema),
  asyncHandler((req, res) => getController().getPaymentById(req, res)),
);

export { paymentRouter };
