import mongoose from 'mongoose';
import { ITransactionRunner } from '../../application/interfaces/ITransactionRunner';
import { transactionRetries } from '../../shared/metrics/metrics';

export class MongoTransactionRunner implements ITransactionRunner {
  run<T>(operation: () => Promise<T>): Promise<T> {
    let attempts = 0;
    return mongoose.connection.transaction(() => {
      if (attempts++ > 0) transactionRetries.inc();
      return operation();
    });
  }
}
