import mongoose, { Document, Schema } from 'mongoose';

export interface ICartItemDocument extends Document {
  productId: mongoose.Types.ObjectId;
  variantId?: mongoose.Types.ObjectId | null;
  name: string;
  sku: string;
  price: number;
  quantity: number;
  image?: string;
  attributes?: Map<string, string>;
  itemTotal: number;
}

export interface ICartDocument extends Document {
  userId: mongoose.Types.ObjectId;
  items: ICartItemDocument[];
  itemCount: number;
  totalQuantity: number;
  subtotal: number;
  discount: number;
  total: number;
  couponCode?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

const CartItemSchema = new Schema(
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
      required: [true, 'Item name is required'],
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
      min: [0, 'Price cannot be negative'],
    },
    quantity: {
      type: Number,
      required: [true, 'Quantity is required'],
      min: [1, 'Quantity must be at least 1'],
      default: 1,
    },
    image: {
      type: String,
      trim: true,
    },
    attributes: {
      type: Map,
      of: String,
      default: {},
    },
    itemTotal: {
      type: Number,
      required: true,
      min: 0,
    },
  },
  {
    _id: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: Record<string, any>) => {
        ret.id = ret._id ? ret._id.toString() : ret.id;
        if (ret.productId && typeof ret.productId === 'object' && ret.productId._id) {
          ret.productId = ret.productId._id.toString();
        } else if (ret.productId) {
          ret.productId = ret.productId.toString();
        }
        if (ret.variantId && typeof ret.variantId === 'object' && ret.variantId._id) {
          ret.variantId = ret.variantId._id.toString();
        } else if (ret.variantId) {
          ret.variantId = ret.variantId.toString();
        }
        delete ret._id;
        return ret;
      },
    },
  },
);

const CartSchema = new Schema<ICartDocument>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      unique: true,
      index: true,
    },
    items: {
      type: [CartItemSchema],
      default: [],
    },
    itemCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalQuantity: {
      type: Number,
      default: 0,
      min: 0,
    },
    subtotal: {
      type: Number,
      default: 0,
      min: 0,
    },
    discount: {
      type: Number,
      default: 0,
      min: 0,
    },
    total: {
      type: Number,
      default: 0,
      min: 0,
    },
    couponCode: {
      type: String,
      default: null,
      trim: true,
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
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

export const CartModel = mongoose.model<ICartDocument>('Cart', CartSchema);
