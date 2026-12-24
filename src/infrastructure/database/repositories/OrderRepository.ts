import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { IOrderRepository } from '../../../application/interfaces/IOrderRepository';
import { IOrder, IOrderItem } from '../../../domain/entities/Order';
import { PaymentMethod } from '../../../domain/enums/PaymentMethod';
import { PaymentStatus } from '../../../domain/enums/PaymentStatus';
import { OrderModel, IOrderDocument } from '../models/OrderModel';
import { OrderQueryDto } from '../../../application/dtos/order.dto';
import { OrderStatus } from '../../../domain/enums/OrderStatus';

/**
 * Ignores case, because older orders hold coupon codes as the customer typed them.
 * The index on userId still applies: collations only affect strings.
 */
export const COUPON_COLLATION = { locale: 'en', strength: 2 };

@injectable()
export class OrderRepository implements IOrderRepository {
  private toEntity(doc: IOrderDocument): IOrder {
    const json = doc.toJSON() as unknown as IOrder;
    delete json.checkoutRevision;
    json.id = doc._id.toString();
    json.userId = doc.userId ? doc.userId.toString() : '';

    if (doc.items && Array.isArray(doc.items)) {
      json.items = doc.items.map((item: any): IOrderItem => ({
        productId: item.productId ? item.productId.toString() : '',
        variantId: item.variantId ? item.variantId.toString() : null,
        name: item.name,
        sku: item.sku,
        price: item.price,
        quantity: item.quantity,
        image: item.image,
        itemTotal: item.itemTotal,
        discount: item.discount,
      }));
    } else {
      json.items = [];
    }

    return json;
  }

  async create(data: Partial<IOrder>): Promise<IOrder> {
    const itemsFormatted = (data.items || []).map((item) => ({
      productId: new mongoose.Types.ObjectId(item.productId),
      variantId:
        item.variantId && mongoose.Types.ObjectId.isValid(item.variantId)
          ? new mongoose.Types.ObjectId(item.variantId)
          : null,
      name: item.name,
      sku: item.sku,
      price: item.price,
      quantity: item.quantity,
      image: item.image,
      itemTotal: item.itemTotal,
      discount: item.discount,
    }));

    const doc = await OrderModel.create({
      ...data,
      userId: new mongoose.Types.ObjectId(data.userId),
      items: itemsFormatted,
    });

    return this.toEntity(doc);
  }

  async findById(id: string): Promise<IOrder | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await OrderModel.findById(id);
    return doc ? this.toEntity(doc) : null;
  }

  async findByOrderNumber(orderNumber: string): Promise<IOrder | null> {
    const doc = await OrderModel.findOne({ orderNumber: orderNumber.trim() });
    return doc ? this.toEntity(doc) : null;
  }

  async findByUserId(
    userId: string,
    query: OrderQueryDto,
  ): Promise<{ orders: IOrder[]; total: number }> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return { orders: [], total: 0 };
    }

    const filter: Record<string, any> = {
      userId: new mongoose.Types.ObjectId(userId),
    };

    if (query.status) {
      filter.orderStatus = query.status;
    }

    if (query.startDate || query.endDate) {
      filter.createdAt = {};
      if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
      if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 10));
    const skip = (page - 1) * limit;

    const [docs, total] = await Promise.all([
      OrderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      OrderModel.countDocuments(filter),
    ]);

    return {
      orders: docs.map((doc) => this.toEntity(doc)),
      total,
    };
  }

  async findAll(query: OrderQueryDto): Promise<{ orders: IOrder[]; total: number }> {
    const filter: Record<string, any> = {};

    if (query.status) {
      filter.orderStatus = query.status;
    }

    if (query.startDate || query.endDate) {
      filter.createdAt = {};
      if (query.startDate) filter.createdAt.$gte = new Date(query.startDate);
      if (query.endDate) filter.createdAt.$lte = new Date(query.endDate);
    }

    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 10));
    const skip = (page - 1) * limit;

    const [docs, total] = await Promise.all([
      OrderModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit),
      // Counting every order one by one is slow, and MongoDB already keeps the total.
      Object.keys(filter).length === 0
        ? OrderModel.estimatedDocumentCount()
        : OrderModel.countDocuments(filter),
    ]);

    return {
      orders: docs.map((doc) => this.toEntity(doc)),
      total,
    };
  }

  async update(id: string, data: Partial<IOrder>): Promise<IOrder | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }

    const updated = await OrderModel.findByIdAndUpdate(
      id,
      { $set: data },
      { returnDocument: 'after' },
    );

    return updated ? this.toEntity(updated) : null;
  }

  async hasDeliveredProduct(userId: string, productId: string): Promise<boolean> {
    if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(productId)) {
      return false;
    }
    const match = await OrderModel.exists({
      userId: new mongoose.Types.ObjectId(userId),
      orderStatus: OrderStatus.DELIVERED,
      'items.productId': new mongoose.Types.ObjectId(productId),
    });
    return match !== null;
  }

  async countByUserId(userId: string): Promise<number> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return 0;
    }
    return OrderModel.countDocuments({ userId: new mongoose.Types.ObjectId(userId) });
  }

  async countCouponRedemptions(userId: string, couponCode: string): Promise<number> {
    if (!mongoose.Types.ObjectId.isValid(userId)) return 0;
    return OrderModel.countDocuments({
      userId: new mongoose.Types.ObjectId(userId),
      couponCode,
      orderStatus: { $ne: OrderStatus.CANCELLED },
    }).collation(COUPON_COLLATION);
  }

  async findUnpaidOnlineIds(
    placedBefore: Date,
    limit: number,
    afterId?: string,
  ): Promise<string[]> {
    const orders = await OrderModel.find({
      orderStatus: OrderStatus.PENDING,
      paymentMethod: PaymentMethod.STRIPE,
      paymentStatus: { $in: [PaymentStatus.PENDING, PaymentStatus.FAILED] },
      createdAt: { $lt: placedBefore },
      ...(afterId ? { _id: { $gt: new mongoose.Types.ObjectId(afterId) } } : {}),
    })
      .select('_id')
      .sort({ _id: 1 })
      .limit(limit)
      .lean();
    return orders.map(({ _id }) => _id.toString());
  }

  async countAll(): Promise<number> {
    return OrderModel.countDocuments();
  }
}
