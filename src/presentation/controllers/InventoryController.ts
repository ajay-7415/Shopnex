import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { InventoryService } from '../../application/services/InventoryService';
import { sendSuccess, sendPaginatedSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class InventoryController {
  constructor(
    @inject(InventoryService)
    private readonly inventoryService: InventoryService,
  ) {}

  getInventory = async (req: Request, res: Response): Promise<void> => {
    const { page, limit, lowStockOnly, search } = req.query;
    const result = await this.inventoryService.getInventory({
      page: page ? Number(page) : undefined,
      limit: limit ? Number(limit) : undefined,
      lowStockOnly: lowStockOnly === 'true',
      search: search as string | undefined,
    });

    sendPaginatedSuccess(res, result.items, result.meta, 'Inventory retrieved successfully');
  };

  getLowStockAlerts = async (_req: Request, res: Response): Promise<void> => {
    const alerts = await this.inventoryService.getLowStockAlerts();
    sendSuccess(res, alerts, 'Low stock alerts retrieved successfully');
  };

  updateStock = async (req: Request, res: Response): Promise<void> => {
    const id = req.params.id as string;
    const item = await this.inventoryService.updateStock(id, req.body);
    sendSuccess(res, item, 'Stock updated successfully');
  };

  bulkUpdateStock = async (req: Request, res: Response): Promise<void> => {
    const result = await this.inventoryService.bulkUpdateStock(req.body);
    sendSuccess(res, result, 'Bulk stock update completed');
  };
}
