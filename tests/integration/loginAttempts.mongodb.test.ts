import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { ILoginAttemptStore } from '../../src/application/interfaces/ILoginAttemptStore';
import { CONSTANTS } from '../../src/config/constants';
import { InMemoryLoginAttemptStore } from '../../src/infrastructure/loginAttempts/InMemoryLoginAttemptStore';
import {
  LoginAttemptModel,
  MongoLoginAttemptStore,
} from '../../src/infrastructure/loginAttempts/MongoLoginAttemptStore';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const { LOCK_MS } = CONSTANTS.LOGIN_LOCKOUT;

/** The rules that both stores must follow. */
function itFollowsTheRules(store: ILoginAttemptStore) {
  const home = '203.0.113.7';
  const abroad = (network: number) => `198.51.100.${network}`;
  let email: string;

  beforeEach(() => {
    email = `${randomUUID()}@example.com`;
  });

  const attempt = async (times: number, ip: string) => {
    const allowed = await Promise.all(
      Array.from({ length: times }, () => store.reserve(email, ip)),
    );
    return allowed.filter(Boolean).length;
  };

  it('allows five attempts from one network, however many are sent at once', async () => {
    expect(await attempt(30, home)).toBe(5);
    expect(await attempt(1, home)).toBe(0);
  });

  it('leaves the customer alone when someone else guesses', async () => {
    await attempt(200, abroad(1));

    expect(await attempt(1, home)).toBe(1);
  });

  it('allows fifty attempts from all networks together', async () => {
    const allowed = await Promise.all(
      Array.from({ length: 15 }, (_, network) => attempt(5, abroad(network))),
    );

    expect(allowed.reduce((sum, count) => sum + count)).toBe(50);
    expect(await attempt(1, home)).toBe(0);
  });

  it('counts IPv6 clients by subnet', async () => {
    expect(await attempt(5, '2001:db8:1:1::1')).toBe(5);
    expect(await attempt(1, '2001:db8:1:1::2')).toBe(0);
  });

  it('forgets the attempts of a network that signs in, but not those of others', async () => {
    for (let network = 0; network < 9; network++) await attempt(5, abroad(network));
    await attempt(4, home);
    await store.succeed(email, home);

    // 45 from abroad and 3 failures from home leave 2 of 50.
    expect(await attempt(5, home)).toBe(2);
  });

  it('forgets everything after a password reset', async () => {
    await attempt(5, home);
    await store.clear(email);

    expect(await attempt(5, home)).toBe(5);
  });
}

describe('Login attempts in memory', () => {
  itFollowsTheRules(new InMemoryLoginAttemptStore());

  it('ends the pause fifteen minutes after the last allowed attempt', async () => {
    jest.useFakeTimers();
    try {
      const store = new InMemoryLoginAttemptStore();
      const reserve = () => store.reserve('a@example.com', '203.0.113.7');
      for (let count = 0; count < 4; count++) await reserve();
      jest.advanceTimersByTime(LOCK_MS - 1_000);
      expect(await reserve()).toBe(true);

      jest.advanceTimersByTime(LOCK_MS - 1_000);
      expect(await reserve()).toBe(false);
      jest.advanceTimersByTime(1_000);
      expect(await reserve()).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});

(mongoUri ? describe : describe.skip)('Login attempts in MongoDB', () => {
  const store = new MongoLoginAttemptStore();

  beforeAll(async () => {
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_logins_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      runtimeAdapters: { os },
    });
    await LoginAttemptModel.init();
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  itFollowsTheRules(store);

  it('starts the full pause with the last allowed attempt, and a new count after it', async () => {
    const reserve = () => store.reserve('a@example.com', '203.0.113.7');
    const network = () => LoginAttemptModel.findOne({ _id: /:/, count: { $gt: 0 } }).orFail();
    await LoginAttemptModel.deleteMany({});
    for (let count = 0; count < 4; count++) await reserve();
    const soon = new Date(Date.now() + 60_000);
    await LoginAttemptModel.updateMany({}, { expiresAt: soon });

    expect(await reserve()).toBe(true);
    const { expiresAt } = await network();
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now() + LOCK_MS - 30_000);
    expect(await reserve()).toBe(false);
    expect((await network()).expiresAt).toEqual(expiresAt);

    await LoginAttemptModel.updateMany({}, { expiresAt: new Date(Date.now() - 1_000) });
    expect(await reserve()).toBe(true);
    expect((await network()).count).toBe(1);
  });

  it('stores no email address and lets MongoDB delete old counts', async () => {
    await store.reserve('someone@example.com', '203.0.113.7');

    expect(JSON.stringify(await LoginAttemptModel.find().lean())).not.toContain('someone');
    expect(await LoginAttemptModel.collection.indexes()).toContainEqual(
      expect.objectContaining({ key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
    );
  });
});
