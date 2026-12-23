import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import {
  CreateReturnData,
  IReturnRepository,
  ReturnQuery,
} from '../../../application/interfaces/IReturnRepository';
import { IReturnRequest } from '../../../domain/entities/ReturnRequest';
import { IReturnRequestDocument, ReturnRequestModel } from '../models/ReturnRequestModel';

@injectable()
export class ReturnRepository implements IReturnRepository {
  private toEntity(doc: IReturnRequestDocument): IReturnRequest {
    return {
      id: String(doc._id),
      returnNumber: doc.returnNumber,
      orderId: doc.orderId.toString(),
      orderNumber: doc.orderNumber,
      userId: doc.userId.toString(),
      items: doc.items.map((item) => ({
        productId: item.productId,
        variantId: item.variantId ?? null,
        name: item.name,
        sku: item.sku,
        unitPrice: item.unitPrice,
        quantity: item.quantity,
        refundAmount: item.refundAmount,
      })),
      reason: doc.reason,
      customerNote: doc.customerNote ?? null,
      status: doc.status,
      refundAmount: doc.refundAmount,
      refundMethod: doc.refundMethod ?? null,
      refundReference: doc.refundReference ?? null,
      restocked: doc.restocked,
      statusHistory: doc.statusHistory.map((change) => ({
        status: change.status,
        note: change.note ?? null,
        changedAt: change.changedAt,
      })),
      createdAt: doc.createdAt,
      updatedAt: doc.updatedAt,
    };
  }

  async create(data: CreateReturnData): Promise<IReturnRequest> {
    const [doc] = await ReturnRequestModel.create([
      {
        ...data,
        orderId: new mongoose.Types.ObjectId(data.orderId),
        userId: new mongoose.Types.ObjectId(data.userId),
      },
    ]);
    return this.toEntity(doc);
  }

  async findById(id: string): Promise<IReturnRequest | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    const doc = await ReturnRequestModel.findById(id);
    return doc ? this.toEntity(doc) : null;
  }

  async findByOrderId(orderId: string): Promise<IReturnRequest[]> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) return [];
    const docs = await ReturnRequestModel.find({ orderId: new mongoose.Types.ObjectId(orderId) });
    return docs.map((doc) => this.toEntity(doc));
  }

  private async page(filter: Record<string, unknown>, query: ReturnQuery) {
    const [docs, total] = await Promise.all([
      ReturnRequestModel.find(filter)
        .sort({ createdAt: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit),
      ReturnRequestModel.countDocuments(filter),
    ]);
    return { returns: docs.map((doc) => this.toEntity(doc)), total };
  }

  async findByUserId(userId: string, query: ReturnQuery) {
    if (!mongoose.Types.ObjectId.isValid(userId)) return { returns: [], total: 0 };
    return this.page(
      {
        userId: new mongoose.Types.ObjectId(userId),
        ...(query.status && { status: query.status }),
      },
      query,
    );
  }

  async findAll(query: ReturnQuery) {
    return this.page(query.status ? { status: query.status } : {}, query);
  }

  async updateIfStatus(
    id: string,
    expectedStatus: IReturnRequest['status'],
    data: Partial<IReturnRequest>,
  ): Promise<IReturnRequest | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) return null;
    // Never let callers rewrite identity or ownership through this path.
    const safe: Partial<IReturnRequest> = { ...data };
    delete safe.id;
    delete safe.orderId;
    delete safe.userId;
    const doc = await ReturnRequestModel.findOneAndUpdate(
      { _id: id, status: expectedStatus },
      { $set: safe },
      { returnDocument: 'after' },
    );
    return doc ? this.toEntity(doc) : null;
  }
}
