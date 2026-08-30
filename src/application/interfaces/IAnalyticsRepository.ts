export interface OverviewMetrics {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  totalProducts: number;
  averageOrderValue: number;
}

export interface SalesDataPoint {
  date: string;
  revenue: number;
  ordersCount: number;
}

export interface TopProductMetric {
  productId: string;
  name: string;
  totalSold: number;
  totalRevenue: number;
  imageUrl?: string;
}

export interface OrderStatusMetric {
  status: string;
  count: number;
  percentage: number;
}

export interface IAnalyticsRepository {
  getOverviewMetrics(): Promise<OverviewMetrics>;
  getSalesTimeSeries(startDate: Date, endDate: Date): Promise<SalesDataPoint[]>;
  getTopSellingProducts(limit?: number): Promise<TopProductMetric[]>;
  getOrderStatusDistribution(): Promise<OrderStatusMetric[]>;
}
