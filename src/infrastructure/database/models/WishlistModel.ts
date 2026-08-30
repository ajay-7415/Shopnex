import mongoose, { Document, Schema } from 'mongoose';

export interface IWishlistItemDocument {
  productId: mongoose.Types.ObjectId;
  addedAt: Date;
}

export interface IWishlistDocument extends Document {
  userId: mongoose.Types.ObjectId;
  items: IWishlistItemDocument[];
  createdAt: Date;
  updatedAt: Date;
}

const WishlistItemSchema = new Schema(
  {
    productId: {
      type: Schema.Types.ObjectId,
      ref: 'Product',
      required: [true, 'Product ID is required'],
    },
    addedAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: false },
);

const WishlistSchema = new Schema(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      unique: true,
      index: true,
    },
    items: {
      type: [WishlistItemSchema],
      default: [],
    },
  },
  {
    timestamps: true,
    toJSON: {
      virtuals: true,
      transform: (_doc, ret: any) => {
        ret.id = ret._id ? ret._id.toString() : '';
        delete ret._id;
        delete ret.__v;
        return ret;
      },
    },
  },
);

export const WishlistModel = mongoose.model<IWishlistDocument>(
  'Wishlist',
  WishlistSchema,
);
