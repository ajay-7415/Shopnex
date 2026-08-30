export interface OverviewMetricsDto {
  totalRevenue: number;
  totalOrders: number;
  totalCustomers: number;
  totalProducts: number;
  averageOrderValue: number;
}

export interface SalesDataPointDto {
  date: string;
  revenue: number;
  ordersCount: number;
}

export interface TopProductDto {
  productId: string;
  name: string;
  totalSold: number;
  totalRevenue: number;
  imageUrl?: string;
}

export interface OrderStatusDto {
  status: string;
  count: number;
  percentage: number;
}
