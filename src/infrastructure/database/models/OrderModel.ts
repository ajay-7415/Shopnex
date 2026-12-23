import mongoose, { Document, Schema } from 'mongoose';
import { OrderStatus } from '../../../domain/enums/OrderStatus';
import { PaymentStatus } from '../../../domain/enums/PaymentStatus';

export interface IOrderItemDocument {
  productId: mongoose.Types.ObjectId;
  variantId?: mongoose.Types.ObjectId | null;
  name: string;
  sku: string;
  price: number;
  quantity: number;
  image?: string;
  itemTotal: number;
}

export interface IShippingAddressDocument {
  fullName: string;
  phone: string;
  addressLine1: string;
  addressLine2?: string;
  city: string;
  state: string;
  postalCode: string;
  country: string;
}

export interface IOrderStatusHistoryDocument {
  status: OrderStatus;
  comment?: string;
  changedAt: Date;
}

export interface IOrderDocument extends Document {
  orderNumber: string;
  userId: mongoose.Types.ObjectId;
  items: IOrderItemDocument[];
  shippingAddress: IShippingAddressDocument;
  paymentMethod: string;
  paymentStatus: PaymentStatus;
  orderStatus: OrderStatus;
  checkoutRevision?: string;
  returnRevision?: string;
  subtotal: number;
  discount: number;
  couponCode?: string | null;
  shippingFee: number;
  tax: number;
  totalAmount: number;
  trackingNumber?: string | null;
  notes?: string | null;
  statusHistory: IOrderStatusHistoryDocument[];
  createdAt: Date;
  updatedAt: Date;
}

const OrderItemSchema = new Schema(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product ID is required'],
    },
    variantId: {
      type: Schema.Types.ObjectId,
      default: null,
    },
    name: {
      type: String,
      required: [true, 'Product name is required'],
      trim: true,
    },
    sku: {
      type: String,
      required: [true, 'SKU is required'],
      trim: true,
    },
    price: {
      type: Number,
      required: [true, 'Price is required'],
      min: 0,
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: 1,
    },
    image: {
      type: String,
      trim: true,
    },
    itemTotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  { _id: false },
);

const ShippingAddressSchema = new Schema(
  {
    fullName: { type: String, required: true, trim: true },
    phone: { type: String, required: true, trim: true },
    addressLine1: { type: String, required: true, trim: true },
    addressLine2: { type: String, trim: true },
    city: { type: String, required: true, trim: true },
    state: { type: String, required: true, trim: true },
    postalCode: { type: String, required: true, trim: true },
    country: { type: String, required: true, trim: true },
  },
  { _id: false },
);

const OrderStatusHistorySchema = new Schema(
  {
    status: {
      type: String,
      enum: Object.values(OrderStatus),
      required: true,
    },
    comment: {
      type: String,
      trim: true,
    },
    changedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const OrderSchema = new Schema<IOrderDocument>(
  {
    orderNumber: {
      type: String,
      required: [true, 'Order number is required'],
      unique: true,
      index: true,
      trim: true,
    },
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
    },
    items: {
      type: [OrderItemSchema],
      required: true,
      validate: [(val: any[]) => val.length > 0, 'Order must contain at least one item'],
    },
    shippingAddress: {
      type: ShippingAddressSchema,
      required: true,
    },
    paymentMethod: {
      type: String,
      required: true,
      default: 'stripe',
    },
    paymentStatus: {
      type: String,
      enum: Object.values(PaymentStatus),
      default: PaymentStatus.PENDING,
    },
    orderStatus: {
      type: String,
      enum: Object.values(OrderStatus),
      default: OrderStatus.PENDING,
    },
    checkoutRevision: { type: String, select: false },
    returnRevision: { type: String, select: false },
    subtotal: {
      type: Number,
      required: true,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    couponCode: {
      type: String,
      default: null,
      trim: true,
    },
    shippingFee: {
      type: Number,
      default: 0,
      min: 0,
    },
    tax: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmount: {
      type: Number,
      required: true,
      min: 0,
    },
    trackingNumber: {
      type: String,
      default: null,
      trim: true,
    },
    notes: {
      type: String,
      default: null,
      trim: true,
    },
    statusHistory: {
      type: [OrderStatusHistorySchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        if (ret.userId && typeof ret.userId === 'object' && ret.userId._id) {
          ret.userId = ret.userId._id.toString();
        } else if (ret.userId) {
          ret.userId = ret.userId.toString();
        }
        if (Array.isArray(ret.items)) {
          ret.items = ret.items.map((item: any) => ({
            ...item,
            productId: item.productId ? item.productId.toString() : item.productId,
            variantId: item.variantId ? item.variantId.toString() : null,
          }));
        }
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

OrderSchema.index({ createdAt: -1 });
// Order lists filter by one of these and show the newest first.
OrderSchema.index({ userId: 1, createdAt: -1 });
OrderSchema.index({ orderStatus: 1, createdAt: -1 });
// Holds every field the revenue reports need, so they do not load the orders.
OrderSchema.index({ paymentStatus: 1, createdAt: 1, orderStatus: 1, totalAmount: 1 });

export const OrderModel = mongoose.model<IOrderDocument>('Order', OrderSchema);
