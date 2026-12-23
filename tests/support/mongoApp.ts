import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import type { Application } from 'express';
import mongoose from 'mongoose';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { SessionService } from '../../src/application/services/SessionService';
import { UserRole } from '../../src/domain/enums/UserRole';
import { UserModel } from '../../src/infrastructure/database/models/UserModel';
import { UserRepository } from '../../src/infrastructure/database/repositories/UserRepository';
import { MongoJobStore } from '../../src/infrastructure/jobs/MongoJobStore';
import { MongoLoginAttemptStore } from '../../src/infrastructure/loginAttempts/MongoLoginAttemptStore';
import { StripeProvider } from '../../src/infrastructure/payment/StripeProvider';
import { MongoSessionRepository } from '../../src/infrastructure/sessions/MongoSessionRepository';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;

/** These tests need transactions, so the server must be a replica set. */
export const describeWithReplicaSet = mongoUri?.includes('replicaSet=') ? describe : describe.skip;

export interface Account {
  id: string;
  email: string;
  password: string;
  sessionId: string;
  accessToken: string;
  refreshToken: string;
}

/**
 * The whole API on its own real database. Only calls to Stripe are replaced, so nothing leaves the machine.
 */
export async function startMongoApp(): Promise<Application> {
  mongoose.set('transactionAsyncLocalStorage', true);
  await mongoose.connect(mongoUri!, {
    dbName: `shopnex_security_test_${randomUUID().replace(/-/g, '')}`,
    serverSelectionTimeoutMS: 5_000,
    // Supply the OS module directly so Jest's VM can build MongoDB handshake metadata.
    runtimeAdapters: { os },
  });

  // Undo the in-memory stand-ins of tests/setup.ts.
  container.register('AccessUserRepository', { useClass: UserRepository });
  container.register('ISessionRepository', { useClass: MongoSessionRepository });
  container.register('ILoginAttemptStore', { useClass: MongoLoginAttemptStore });
  container.register('IJobStore', { useClass: MongoJobStore });
  // Webhook signatures are still checked for real; that needs no network.
  const stripe = container.resolve(StripeProvider);
  stripe.createCheckoutSession = async () => ({
    sessionId: `cs_test_${randomUUID()}`,
    url: 'https://checkout.stripe.com/c/pay/test',
    paymentIntentId: null,
  });
  stripe.expireCheckoutSession = async () => undefined;
  container.registerInstance(StripeProvider, stripe);

  const app = createApp();
  // An index build blocks writes made while a transaction is open, so finish them all first.
  await Promise.all(Object.values(mongoose.connection.models).map((model) => model.init()));
  return app;
}

export async function stopMongoApp(): Promise<void> {
  try {
    if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
  } finally {
    await mongoose.disconnect();
  }
}

/** Creates an account and signs it in on one device. */
export async function createAccount(role = UserRole.CUSTOMER): Promise<Account> {
  const email = `${randomUUID()}@example.com`;
  const password = 'Password123!';
  const { id } = await new UserRepository().create({
    email,
    password,
    firstName: 'Test',
    lastName: 'User',
    role,
  });
  const session = await signIn(id);
  return { id, email, password, ...session };
}

/** Signs an existing account in on another device. */
export async function signIn(
  userId: string,
): Promise<Pick<Account, 'sessionId' | 'accessToken' | 'refreshToken'>> {
  const user = (await new UserRepository().findById(userId))!;
  const { accessToken, refreshToken } = await container.resolve(SessionService).start(user);
  const { sid } = JSON.parse(Buffer.from(accessToken.split('.')[1], 'base64url').toString());
  return { sessionId: sid, accessToken, refreshToken };
}

export const storedUser = (id: string) =>
  UserModel.findById(id).select('+refreshToken +passwordResetToken').orFail();
