import mongoose from 'mongoose';
import { IWebhookReceiptStore } from '../../application/interfaces/IWebhookReceiptStore';

const StripeWebhookReceipt = mongoose.model(
  'StripeWebhookReceipt',
  new mongoose.Schema({ _id: { type: String, required: true } }, { timestamps: true }),
);

export class MongoWebhookReceiptStore implements IWebhookReceiptStore {
  async processOnce(eventId: string, operation: () => Promise<void>): Promise<void> {
    try {
      await mongoose.connection.transaction(async () => {
        if (await StripeWebhookReceipt.exists({ _id: eventId })) return;
        await StripeWebhookReceipt.create({ _id: eventId });
        await operation();
      });
    } catch (error) {
      // A concurrent delivery can commit its receipt before this transaction inserts it.
      if (
        error instanceof mongoose.mongo.MongoServerError &&
        error.code === 11000 &&
        (await StripeWebhookReceipt.exists({ _id: eventId }))
      ) {
        return;
      }
      throw error;
    }
  }
}
