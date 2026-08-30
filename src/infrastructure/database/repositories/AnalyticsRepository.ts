import { injectable } from 'tsyringe';
import {
  IAnalyticsRepository,
  OverviewMetrics,
  SalesDataPoint,
  TopProductMetric,
  OrderStatusMetric,
} from '../../../application/interfaces/IAnalyticsRepository';
import { OrderModel } from '../models/OrderModel';
import { UserModel } from '../models/UserModel';
import { ProductModel } from '../models/ProductModel';
import { PaymentStatus } from '../../../domain/enums/PaymentStatus';
import { OrderStatus } from '../../../domain/enums/OrderStatus';

@injectable()
export class AnalyticsRepository implements IAnalyticsRepository {
  async getOverviewMetrics(): Promise<OverviewMetrics> {
    const [orderAggregation, totalCustomers, totalProducts] = await Promise.all([
      OrderModel.aggregate([
        {
          $match: {
            paymentStatus: PaymentStatus.PAID,
            status: { $ne: OrderStatus.CANCELLED },
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: '$totalAmount' },
            totalOrders: { $sum: 1 },
          },
        },
      ]),
      UserModel.countDocuments(),
      ProductModel.countDocuments({ isActive: true }),
    ]);

    const rev = orderAggregation[0]?.totalRevenue || 0;
    const ordCount = orderAggregation[0]?.totalOrders || 0;
    const aov = ordCount > 0 ? Number((rev / ordCount).toFixed(2)) : 0;

    return {
      totalRevenue: Number(rev.toFixed(2)),
      totalOrders: ordCount,
      totalCustomers,
      totalProducts,
      averageOrderValue: aov,
    };
  }

  async getSalesTimeSeries(
    startDate: Date,
    endDate: Date,
  ): Promise<SalesDataPoint[]> {
    const results = await OrderModel.aggregate([
      {
        $match: {
          createdAt: { $gte: startDate, $lte: endDate },
          paymentStatus: PaymentStatus.PAID,
          status: { $ne: OrderStatus.CANCELLED },
        },
      },
      {
        $group: {
          _id: {
            $dateToString: { format: '%Y-%m-%d', date: '$createdAt' },
          },
          revenue: { $sum: '$totalAmount' },
          ordersCount: { $sum: 1 },
        },
      },
      { $sort: { _id: 1 } },
    ]);

    return results.map((r) => ({
      date: r._id,
      revenue: Number(r.revenue.toFixed(2)),
      ordersCount: r.ordersCount,
    }));
  }

  async getTopSellingProducts(limit: number = 5): Promise<TopProductMetric[]> {
    const results = await OrderModel.aggregate([
      {
        $match: {
          paymentStatus: PaymentStatus.PAID,
          status: { $ne: OrderStatus.CANCELLED },
        },
      },
      { $unwind: '$items' },
      {
        $group: {
          _id: '$items.productId',
          name: { $first: '$items.name' },
          imageUrl: { $first: '$items.image' },
          totalSold: { $sum: '$items.quantity' },
          totalRevenue: { $sum: '$items.itemTotal' },
        },
      },
      { $sort: { totalSold: -1 } },
      { $limit: limit },
    ]);

    return results.map((p) => ({
      productId: p._id ? p._id.toString() : '',
      name: p.name || 'Unknown Product',
      totalSold: p.totalSold || 0,
      totalRevenue: Number((p.totalRevenue || 0).toFixed(2)),
      imageUrl: p.imageUrl,
    }));
  }

  async getOrderStatusDistribution(): Promise<OrderStatusMetric[]> {
    const [results, totalOrders] = await Promise.all([
      OrderModel.aggregate([
        {
          $group: {
            _id: '$status',
            count: { $sum: 1 },
          },
        },
      ]),
      OrderModel.countDocuments(),
    ]);

    return results.map((r) => {
      const percentage =
        totalOrders > 0
          ? Number(((r.count / totalOrders) * 100).toFixed(2))
          : 0;

      return {
        status: r._id,
        count: r.count,
        percentage,
      };
    });
  }
}
