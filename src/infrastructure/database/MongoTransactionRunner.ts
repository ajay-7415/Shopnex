import mongoose from 'mongoose';
import { ITransactionRunner } from '../../application/interfaces/ITransactionRunner';

export class MongoTransactionRunner implements ITransactionRunner {
  run<T>(operation: () => Promise<T>): Promise<T> {
    return mongoose.connection.transaction(operation);
  }
}
