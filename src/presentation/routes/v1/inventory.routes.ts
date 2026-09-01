import { Router } from 'express';
import { container } from 'tsyringe';
import { InventoryController } from '../../controllers/InventoryController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  updateInventoryStockSchema,
  bulkInventoryUpdateSchema,
  inventoryQuerySchema,
} from '../../validators/inventory.validator';
import { asyncHandler } from '../../../shared/utils';

const inventoryRouter = Router();
const getController = () => container.resolve(InventoryController);

// All inventory endpoints are guarded for admin access
inventoryRouter.use(authenticate, authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN));

inventoryRouter.get(
  '/',
  validate(inventoryQuerySchema),
  asyncHandler((req, res) => getController().getInventory(req, res)),
);

inventoryRouter.get(
  '/low-stock',
  asyncHandler((req, res) => getController().getLowStockAlerts(req, res)),
);

inventoryRouter.patch(
  '/:id',
  validate(updateInventoryStockSchema),
  asyncHandler((req, res) => getController().updateStock(req, res)),
);

inventoryRouter.post(
  '/bulk-update',
  validate(bulkInventoryUpdateSchema),
  asyncHandler((req, res) => getController().bulkUpdateStock(req, res)),
);

export { inventoryRouter };
