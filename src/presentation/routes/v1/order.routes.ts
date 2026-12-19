import { Router } from 'express';
import { container } from 'tsyringe';
import { OrderController } from '../../controllers/OrderController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  createOrderSchema,
  updateOrderStatusSchema,
  cancelOrderSchema,
  orderQuerySchema,
  orderIdParamSchema,
} from '../../validators/order.validator';
import { requireVerifiedEmail } from '../../middleware/verifiedEmail.middleware';
import { asyncHandler } from '../../../shared/utils';

const orderRouter = Router();
const getController = () => container.resolve(OrderController);

// All order routes require authentication
orderRouter.use(authenticate);

// Customer routes
orderRouter.post(
  '/',
  requireVerifiedEmail(),
  validate(createOrderSchema),
  asyncHandler((req, res) => getController().createOrder(req, res)),
);

orderRouter.get(
  '/',
  validate(orderQuerySchema),
  asyncHandler((req, res) => getController().getUserOrders(req, res)),
);

// Admin-specific routes
orderRouter.get(
  '/admin/all',
  authorize(UserRole.ADMIN),
  validate(orderQuerySchema),
  asyncHandler((req, res) => getController().getAllOrdersAdmin(req, res)),
);

orderRouter.patch(
  '/:id/status',
  authorize(UserRole.ADMIN),
  validate(updateOrderStatusSchema),
  asyncHandler((req, res) => getController().updateOrderStatusAdmin(req, res)),
);

// Specific order operations (Customer / Admin)
orderRouter.get(
  '/:id/tracking',
  validate(orderIdParamSchema),
  asyncHandler((req, res) => getController().getTracking(req, res)),
);

orderRouter.get(
  '/:id/receipt',
  validate(orderIdParamSchema),
  asyncHandler((req, res) => getController().getReceipt(req, res)),
);

orderRouter.get(
  '/:id',
  validate(orderIdParamSchema),
  asyncHandler((req, res) => getController().getOrderById(req, res)),
);

orderRouter.patch(
  '/:id/cancel',
  validate(cancelOrderSchema),
  asyncHandler((req, res) => getController().cancelOrder(req, res)),
);

export { orderRouter };
