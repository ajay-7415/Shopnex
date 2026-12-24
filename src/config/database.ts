import mongoose from 'mongoose';
import { env } from './env';
import { logger } from '../shared/logger/Logger';

/**
 * Establishes a connection to MongoDB.
 * Requests share a pool of connections and wait when all of them are in use.
 */
export async function connectDatabase(): Promise<void> {
  mongoose.set('strictQuery', true);
  mongoose.set('transactionAsyncLocalStorage', true);

  await mongoose.connect(env.MONGODB_URI, {
    maxPoolSize: env.MONGODB_MAX_POOL_SIZE,
    minPoolSize: 2,
    // Without a limit, requests pile up in memory when the database cannot keep up.
    waitQueueTimeoutMS: 10_000,
    serverSelectionTimeoutMS: 5000,
    socketTimeoutMS: 45000,
  });

  logger.info('✅ MongoDB connected successfully');

  mongoose.connection.on('error', (error) => {
    logger.error({ error }, '❌ MongoDB connection error');
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('⚠️ MongoDB disconnected');
  });
}

/**
 * Gracefully disconnects from MongoDB.
 */
export async function disconnectDatabase(): Promise<void> {
  try {
    await mongoose.disconnect();
    logger.info('MongoDB disconnected gracefully');
  } catch (error) {
    logger.error({ error }, 'Error disconnecting from MongoDB');
  }
}
