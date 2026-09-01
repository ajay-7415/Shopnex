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

/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Retrieve inventory status
 *     description: Returns paginated product stock levels with calculated stock statuses
 *     tags:
 *       - Inventory
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: query
 *         name: page
 *         schema:
 *           type: integer
 *         description: Page number
 *       - in: query
 *         name: limit
 *         schema:
 *           type: integer
 *         description: Number of items per page
 *       - in: query
 *         name: lowStockOnly
 *         schema:
 *           type: boolean
 *         description: Filter items that are at or below low stock threshold
 *       - in: query
 *         name: search
 *         schema:
 *           type: string
 *         description: Search by product name or SKU
 *     responses:
 *       200:
 *         description: Inventory list retrieved successfully
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden - Admin access required
 */
inventoryRouter.get(
  '/',
  validate(inventoryQuerySchema),
  asyncHandler((req, res) => getController().getInventory(req, res)),
);

/**
 * @swagger
 * /inventory/low-stock:
 *   get:
 *     summary: Retrieve low stock alerts
 *     description: Returns active products currently at or below their low-stock threshold
 *     tags:
 *       - Inventory
 *     security:
 *       - bearerAuth: []
 *     responses:
 *       200:
 *         description: Low stock alerts retrieved successfully
 *       401:
 *         description: Unauthorized
 *       403:
 *         description: Forbidden - Admin access required
 */
inventoryRouter.get(
  '/low-stock',
  asyncHandler((req, res) => getController().getLowStockAlerts(req, res)),
);

/**
 * @swagger
 * /inventory/{id}:
 *   patch:
 *     summary: Update product stock level
 *     description: Update individual product inventory stock and optional low-stock threshold
 *     tags:
 *       - Inventory
 *     security:
 *       - bearerAuth: []
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         description: Product ID
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/UpdateInventoryStockRequest'
 *     responses:
 *       200:
 *         description: Stock updated successfully
 *       400:
 *         description: Validation error
 *       404:
 *         description: Product not found
 */
inventoryRouter.patch(
  '/:id',
  validate(updateInventoryStockSchema),
  asyncHandler((req, res) => getController().updateStock(req, res)),
);

/**
 * @swagger
 * /inventory/bulk-update:
 *   post:
 *     summary: Bulk update inventory
 *     description: Batch update stock counts for multiple products by ID or SKU
 *     tags:
 *       - Inventory
 *     security:
 *       - bearerAuth: []
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             $ref: '#/components/schemas/BulkInventoryUpdateRequest'
 *     responses:
 *       200:
 *         description: Bulk stock update completed
 *       400:
 *         description: Validation error
 */
inventoryRouter.post(
  '/bulk-update',
  validate(bulkInventoryUpdateSchema),
  asyncHandler((req, res) => getController().bulkUpdateStock(req, res)),
);

export { inventoryRouter };
