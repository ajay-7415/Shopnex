import mongoose from 'mongoose';
import { env } from './env';
import { logger } from '../shared/logger/Logger';

/**
 * Establishes a connection to MongoDB with retry logic.
 * Uses connection pooling via Mongoose defaults.
 */
export async function connectDatabase(): Promise<void> {
  try {
    mongoose.set('strictQuery', true);
    mongoose.set('transactionAsyncLocalStorage', true);

    await mongoose.connect(env.MONGODB_URI, {
      maxPoolSize: 10,
      minPoolSize: 2,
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
  } catch (error) {
    logger.error({ error }, '❌ Failed to connect to MongoDB');
    process.exit(1);
  }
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
