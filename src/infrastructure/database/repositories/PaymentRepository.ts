import mongoose from 'mongoose';
import { injectable } from 'tsyringe';
import { IPaymentRepository } from '../../../application/interfaces/IPaymentRepository';
import { IPayment } from '../../../domain/entities/Payment';
import { PaymentModel, IPaymentDocument } from '../models/PaymentModel';

@injectable()
export class PaymentRepository implements IPaymentRepository {
  private toEntity(doc: IPaymentDocument): IPayment {
    const json = doc.toJSON() as unknown as IPayment;
    json.id = doc._id ? doc._id.toString() : '';
    json.orderId = doc.orderId ? doc.orderId.toString() : '';
    json.userId = doc.userId ? doc.userId.toString() : '';
    return json;
  }

  async create(data: Partial<IPayment>): Promise<IPayment> {
    const orderId = new mongoose.Types.ObjectId(data.orderId);
    const doc = await PaymentModel.findOneAndUpdate(
      { _id: orderId },
      { $setOnInsert: { ...data, orderId, userId: new mongoose.Types.ObjectId(data.userId) } },
      { upsert: true, returnDocument: 'after', runValidators: true },
    );
    if (!doc) throw new Error('Could not register payment');
    return this.toEntity(doc);
  }

  async findById(id: string): Promise<IPayment | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await PaymentModel.findById(id);
    return doc ? this.toEntity(doc) : null;
  }

  async findByOrderId(orderId: string): Promise<IPayment | null> {
    if (!mongoose.Types.ObjectId.isValid(orderId)) {
      return null;
    }
    const doc = await PaymentModel.findOne({
      orderId: new mongoose.Types.ObjectId(orderId),
    }).sort({ createdAt: -1 });
    return doc ? this.toEntity(doc) : null;
  }

  async findByStripeSessionId(sessionId: string): Promise<IPayment | null> {
    const doc = await PaymentModel.findOne({ stripeSessionId: sessionId });
    return doc ? this.toEntity(doc) : null;
  }

  async findByPaymentIntentId(paymentIntentId: string): Promise<IPayment | null> {
    const doc = await PaymentModel.findOne({ stripePaymentIntentId: paymentIntentId });
    return doc ? this.toEntity(doc) : null;
  }

  async findByTransactionId(transactionId: string): Promise<IPayment | null> {
    const doc = await PaymentModel.findOne({ transactionId });
    return doc ? this.toEntity(doc) : null;
  }

  async update(id: string, data: Partial<IPayment>): Promise<IPayment | null> {
    if (!mongoose.Types.ObjectId.isValid(id)) {
      return null;
    }
    const doc = await PaymentModel.findByIdAndUpdate(id, data, { returnDocument: 'after' });
    return doc ? this.toEntity(doc) : null;
  }

  async findUserPayments(
    userId: string,
    limit: number = 20,
    skip: number = 0,
  ): Promise<{ payments: IPayment[]; total: number }> {
    if (!mongoose.Types.ObjectId.isValid(userId)) {
      return { payments: [], total: 0 };
    }
    const query = { userId: new mongoose.Types.ObjectId(userId) };
    const [docs, total] = await Promise.all([
      PaymentModel.find(query).sort({ createdAt: -1 }).skip(skip).limit(limit),
      PaymentModel.countDocuments(query),
    ]);
    return {
      payments: docs.map((doc) => this.toEntity(doc)),
      total,
    };
  }
}
