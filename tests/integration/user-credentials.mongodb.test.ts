import { randomUUID } from 'node:crypto';
import * as os from 'node:os';
import mongoose from 'mongoose';
import { UserModel } from '../../src/infrastructure/database/models/UserModel';
import { UserRepository } from '../../src/infrastructure/database/repositories/UserRepository';

const mongoUri = process.env.SHOPNEX_TEST_MONGODB_URI;
const describeWithMongo = mongoUri ? describe : describe.skip;

describeWithMongo('User credentials in MongoDB', () => {
  const users = new UserRepository();
  let userId: string;

  beforeAll(async () => {
    await mongoose.connect(mongoUri!, {
      dbName: `shopnex_users_test_${randomUUID().replace(/-/g, '')}`,
      serverSelectionTimeoutMS: 5_000,
      runtimeAdapters: { os },
    });
  });

  afterAll(async () => {
    try {
      if (mongoose.connection.readyState === 1) await mongoose.connection.dropDatabase();
    } finally {
      await mongoose.disconnect();
    }
  });

  beforeEach(async () => {
    const user = await users.create({
      email: `${randomUUID()}@example.com`,
      password: 'Password123!',
      firstName: 'Test',
      lastName: 'User',
    });
    userId = user.id;
  });

  const lockState = async () => {
    const user = await UserModel.findById(userId);
    return { attempts: user!.loginAttempts, lockUntil: user!.lockUntil };
  };

  it('counts parallel failed logins and locks the account', async () => {
    await Promise.all(Array.from({ length: 5 }, () => users.incrementLoginAttempts(userId)));

    const { attempts, lockUntil } = await lockState();
    expect(attempts).toBe(5);
    expect(lockUntil!.getTime()).toBeGreaterThan(Date.now());

    await users.incrementLoginAttempts(userId);
    expect((await lockState()).lockUntil).toEqual(lockUntil);
  });

  it('starts a new count once a lock has expired', async () => {
    await UserModel.updateOne(
      { _id: userId },
      { loginAttempts: 5, lockUntil: new Date(Date.now() - 1000) },
    );

    await users.incrementLoginAttempts(userId);

    expect(await lockState()).toEqual({ attempts: 1, lockUntil: null });
  });

  it('records password changes without exposing them on ordinary reads', async () => {
    expect((await users.findById(userId, 'passwordChangedAt'))!.passwordChangedAt).toBeUndefined();

    await users.update(userId, { password: 'NewPassword123!' });

    const user = await users.findById(userId, 'passwordChangedAt');
    expect(user!.passwordChangedAt).toBeInstanceOf(Date);
    expect(await users.findById(userId)).not.toHaveProperty('passwordChangedAt');
  });

  it('rotates a refresh token once and revokes only the matching family', async () => {
    await users.update(userId, { refreshToken: 'first', refreshTokenFamily: 'family-1' });
    const next = {
      refreshToken: 'second',
      refreshTokenFamily: 'family-1',
      previousRefreshToken: 'first',
      refreshTokenRotatedAt: new Date(),
    };

    const rotations = await Promise.all([
      users.rotateRefreshToken(userId, 'first', next),
      users.rotateRefreshToken(userId, 'first', next),
    ]);
    expect(rotations.sort()).toEqual([false, true]);

    await users.revokeRefreshTokenFamily(userId, 'family-2');
    expect(await users.findById(userId, 'refreshToken')).toMatchObject(next);
    expect(await users.findById(userId)).not.toHaveProperty('previousRefreshToken');
    await users.revokeRefreshTokenFamily(userId, 'family-1');
    expect((await users.findById(userId, 'refreshToken'))!.refreshToken).toBeNull();
  });
});
