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

export const INVENTORY_SWAGGER_DOCS = true;
