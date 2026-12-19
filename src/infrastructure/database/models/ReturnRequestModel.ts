import mongoose, { Document, Schema } from 'mongoose';
import {
  IReturnItem,
  IReturnStatusChange,
  ReturnReason,
  ReturnStatus,
} from '../../../domain/entities/ReturnRequest';

export interface IReturnRequestDocument extends Document {
  returnNumber: string;
  orderId: mongoose.Types.ObjectId;
  orderNumber: string;
  userId: mongoose.Types.ObjectId;
  items: IReturnItem[];
  reason: ReturnReason;
  customerNote: string | null;
  status: ReturnStatus;
  refundAmount: number;
  refundMethod: 'stripe' | 'manual' | null;
  refundReference: string | null;
  restocked: boolean;
  statusHistory: IReturnStatusChange[];
  createdAt: Date;
  updatedAt: Date;
}

const ReturnItemSchema = new Schema<IReturnItem>(
  {
    productId: { type: String, required: true },
    variantId: { type: String, default: null },
    name: { type: String, required: true },
    sku: { type: String, required: true },
    unitPrice: { type: Number, required: true, min: 0 },
    quantity: { type: Number, required: true, min: 1 },
    refundAmount: { type: Number, required: true, min: 0 },
  },
  { _id: false },
);

const StatusChangeSchema = new Schema<IReturnStatusChange>(
  {
    status: { type: String, enum: Object.values(ReturnStatus), required: true },
    note: { type: String, default: null, maxlength: 1000 },
    changedAt: { type: Date, required: true },
  },
  { _id: false },
);

const ReturnRequestSchema = new Schema<IReturnRequestDocument>(
  {
    returnNumber: { type: String, required: true, unique: true },
    orderId: { type: Schema.Types.ObjectId, ref: 'Order', required: true, index: true },
    orderNumber: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    items: { type: [ReturnItemSchema], required: true },
    reason: { type: String, enum: Object.values(ReturnReason), required: true },
    customerNote: { type: String, default: null, maxlength: 1000 },
    status: {
      type: String,
      enum: Object.values(ReturnStatus),
      default: ReturnStatus.REQUESTED,
      index: true,
    },
    refundAmount: { type: Number, required: true, min: 0 },
    refundMethod: { type: String, enum: ['stripe', 'manual', null], default: null },
    refundReference: { type: String, default: null },
    restocked: { type: Boolean, default: false },
    statusHistory: { type: [StatusChangeSchema], default: [] },
  },
  { timestamps: true },
);

ReturnRequestSchema.index({ userId: 1, createdAt: -1 });

export const ReturnRequestModel = mongoose.model<IReturnRequestDocument>(
  'ReturnRequest',
  ReturnRequestSchema,
);
