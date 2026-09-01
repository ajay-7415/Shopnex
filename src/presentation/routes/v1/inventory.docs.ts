/**
 * @swagger
 * /inventory:
 *   get:
 *     summary: Retrieve inventory status
 *     tags: [Inventory]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: query
 *         name: page
 *         schema: { type: integer }
 *       - in: query
 *         name: limit
 *         schema: { type: integer }
 *       - in: query
 *         name: lowStockOnly
 *         schema: { type: boolean }
 *       - in: query
 *         name: search
 *         schema: { type: string }
 *     responses:
 *       200: { description: Inventory list retrieved successfully }
 *       401: { description: Unauthorized }
 *       403: { description: Forbidden - Admin access required }
 */

/**
 * @swagger
 * /inventory/low-stock:
 *   get:
 *     summary: Retrieve low stock alerts
 *     tags: [Inventory]
 *     security: [{ bearerAuth: [] }]
 *     responses:
 *       200: { description: Low stock alerts retrieved successfully }
 *       401: { description: Unauthorized }
 *       403: { description: Forbidden - Admin access required }
 */

/**
 * @swagger
 * /inventory/{id}:
 *   patch:
 *     summary: Update product stock level
 *     tags: [Inventory]
 *     security: [{ bearerAuth: [] }]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema: { type: string }
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/UpdateInventoryStockRequest' }
 *     responses:
 *       200: { description: Stock updated successfully }
 *       400: { description: Validation error }
 *       404: { description: Product not found }
 */

/**
 * @swagger
 * /inventory/bulk-update:
 *   post:
 *     summary: Bulk update inventory
 *     tags: [Inventory]
 *     security: [{ bearerAuth: [] }]
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema: { $ref: '#/components/schemas/BulkInventoryUpdateRequest' }
 *     responses:
 *       200: { description: Bulk stock update completed }
 *       400: { description: Validation error }
 */
export const INVENTORY_SWAGGER_DOCS = true;
