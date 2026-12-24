import { inject, injectable } from 'tsyringe';
import { ICacheService } from '../interfaces/ICacheService';
import { IAnalyticsRepository } from '../interfaces/IAnalyticsRepository';
import {
  OverviewMetricsDto,
  SalesDataPointDto,
  TopProductDto,
  OrderStatusDto,
} from '../dtos/analytics.dto';
import { ValidationError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';

/** How long the all-time reports may be out of date. */
const REPORT_TTL_SECONDS = 60;

@injectable()
export class AnalyticsService {
  constructor(
    @inject('IAnalyticsRepository')
    private readonly analyticsRepo: IAnalyticsRepository,
    @inject('ICacheService')
    private readonly cache: Pick<ICacheService, 'getOrLoad'>,
  ) {}

  async getOverview(): Promise<OverviewMetricsDto> {
    logger.info('Fetching overview analytics metrics');
    // This and the top products read every paid order there is, so admins share the result.
    return this.cache.getOrLoad('analytics:overview', REPORT_TTL_SECONDS, () =>
      this.analyticsRepo.getOverviewMetrics(),
    );
  }

  async getSales(startDateStr?: string, endDateStr?: string): Promise<SalesDataPointDto[]> {
    const end = endDateStr ? new Date(endDateStr) : new Date();
    const start = startDateStr
      ? new Date(startDateStr)
      : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    if (isNaN(start.getTime()) || isNaN(end.getTime())) {
      throw new ValidationError('Invalid date format provided for sales range');
    }

    if (start > end) {
      throw new ValidationError('Start date cannot be after end date');
    }

    logger.info(`Fetching sales analytics between ${start.toISOString()} and ${end.toISOString()}`);
    return this.analyticsRepo.getSalesTimeSeries(start, end);
  }

  async getTopProducts(limitNum?: number): Promise<TopProductDto[]> {
    const limit = limitNum && limitNum > 0 && limitNum <= 50 ? limitNum : 5;
    logger.info(`Fetching top ${limit} selling products`);
    return this.cache.getOrLoad(`analytics:top-products:${limit}`, REPORT_TTL_SECONDS, () =>
      this.analyticsRepo.getTopSellingProducts(limit),
    );
  }

  async getOrderStatus(): Promise<OrderStatusDto[]> {
    logger.info('Fetching order status breakdown');
    return this.analyticsRepo.getOrderStatusDistribution();
  }
}
