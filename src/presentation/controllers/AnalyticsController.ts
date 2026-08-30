import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { AnalyticsService } from '../../application/services/AnalyticsService';
import { sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class AnalyticsController {
  constructor(
    @inject(AnalyticsService)
    private readonly analyticsService: AnalyticsService,
  ) {}

  getOverview = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.analyticsService.getOverview();
    sendSuccess(res, data, 'Overview analytics retrieved successfully');
  };

  getSales = async (req: Request, res: Response): Promise<void> => {
    const startDate = req.query.startDate as string;
    const endDate = req.query.endDate as string;
    const data = await this.analyticsService.getSales(startDate, endDate);
    sendSuccess(res, data, 'Sales metrics retrieved successfully');
  };

  getTopProducts = async (req: Request, res: Response): Promise<void> => {
    const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 5;
    const data = await this.analyticsService.getTopProducts(limit);
    sendSuccess(res, data, 'Top selling products retrieved successfully');
  };

  getOrderStatus = async (_req: Request, res: Response): Promise<void> => {
    const data = await this.analyticsService.getOrderStatus();
    sendSuccess(res, data, 'Order status distribution retrieved successfully');
  };
}
