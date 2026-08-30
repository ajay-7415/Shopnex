import { Router } from 'express';
import { container } from 'tsyringe';
import { AnalyticsController } from '../../controllers/AnalyticsController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import { asyncHandler } from '../../../shared/utils';

const analyticsRouter = Router();
const getController = () => container.resolve(AnalyticsController);

// All analytics endpoints are restricted to ADMIN users
analyticsRouter.use(authenticate, authorize(UserRole.ADMIN));

analyticsRouter.get(
  '/overview',
  asyncHandler((req, res) => getController().getOverview(req, res)),
);

analyticsRouter.get(
  '/sales',
  asyncHandler((req, res) => getController().getSales(req, res)),
);

analyticsRouter.get(
  '/top-products',
  asyncHandler((req, res) => getController().getTopProducts(req, res)),
);

analyticsRouter.get(
  '/order-status',
  asyncHandler((req, res) => getController().getOrderStatus(req, res)),
);

export { analyticsRouter };
