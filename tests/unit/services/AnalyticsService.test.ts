import 'reflect-metadata';
import { AnalyticsService } from '../../../src/application/services/AnalyticsService';
import { IAnalyticsRepository } from '../../../src/application/interfaces/IAnalyticsRepository';
import { RedisCacheService } from '../../../src/infrastructure/cache/RedisCacheService';
import { ValidationError } from '../../../src/shared/errors';

describe('AnalyticsService (Unit Tests)', () => {
  let service: AnalyticsService;
  let mockRepo: jest.Mocked<IAnalyticsRepository>;

  const mockOverview = {
    totalRevenue: 15450.5,
    totalOrders: 120,
    totalCustomers: 85,
    totalProducts: 42,
    averageOrderValue: 128.75,
  };

  const mockSales = [
    { date: '2026-08-01', revenue: 500, ordersCount: 4 },
    { date: '2026-08-02', revenue: 750, ordersCount: 6 },
  ];

  const mockTopProducts = [
    {
      productId: 'prod-1',
      name: 'Wireless Headphones',
      totalSold: 35,
      totalRevenue: 3496.5,
      imageUrl: 'https://cdn.example.com/headphones.jpg',
    },
  ];

  const mockOrderStatus = [
    { status: 'DELIVERED', count: 80, percentage: 66.67 },
    { status: 'PROCESSING', count: 40, percentage: 33.33 },
  ];

  beforeEach(() => {
    mockRepo = {
      getOverviewMetrics: jest.fn().mockResolvedValue(mockOverview),
      getSalesTimeSeries: jest.fn().mockResolvedValue(mockSales),
      getTopSellingProducts: jest.fn().mockResolvedValue(mockTopProducts),
      getOrderStatusDistribution: jest.fn().mockResolvedValue(mockOrderStatus),
    };

    service = new AnalyticsService(mockRepo, new RedisCacheService());
  });

  describe('getOverview', () => {
    it('should return overview metrics', async () => {
      const result = await service.getOverview();

      expect(result).toEqual(mockOverview);
      expect(mockRepo.getOverviewMetrics).toHaveBeenCalled();
    });
  });

  it('runs the all-time reports once for admins who open the dashboard together', async () => {
    await Promise.all([service.getOverview(), service.getOverview()]);
    await Promise.all([service.getTopProducts(5), service.getTopProducts(5)]);
    await service.getTopProducts(10);

    expect(mockRepo.getOverviewMetrics).toHaveBeenCalledTimes(1);
    expect(mockRepo.getTopSellingProducts.mock.calls).toEqual([[5], [10]]);
  });

  describe('getSales', () => {
    it('should return sales data for valid date range', async () => {
      const result = await service.getSales('2026-08-01', '2026-08-15');

      expect(result).toEqual(mockSales);
      expect(mockRepo.getSalesTimeSeries).toHaveBeenCalled();
    });

    it('should throw ValidationError if start date is after end date', async () => {
      await expect(service.getSales('2026-08-20', '2026-08-10')).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError if date string is invalid', async () => {
      await expect(service.getSales('not-a-date', '2026-08-10')).rejects.toThrow(ValidationError);
    });
  });

  describe('getTopProducts', () => {
    it('should return top products with custom limit', async () => {
      const result = await service.getTopProducts(10);

      expect(result).toEqual(mockTopProducts);
      expect(mockRepo.getTopSellingProducts).toHaveBeenCalledWith(10);
    });

    it('should default limit to 5 if not provided or invalid', async () => {
      await service.getTopProducts(-2);
      expect(mockRepo.getTopSellingProducts).toHaveBeenCalledWith(5);
    });
  });

  describe('getOrderStatus', () => {
    it('should return order status distribution', async () => {
      const result = await service.getOrderStatus();

      expect(result).toEqual(mockOrderStatus);
      expect(mockRepo.getOrderStatusDistribution).toHaveBeenCalled();
    });
  });
});
