import type { Application } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../../src/config/env';
import { SessionModel } from '../../src/infrastructure/sessions/MongoSessionRepository';
import {
  createAccount,
  describeWithReplicaSet,
  startMongoApp,
  stopMongoApp,
  storedUser,
} from '../support/mongoApp';

describeWithReplicaSet('Authentication in MongoDB', () => {
  let app: Application;

  beforeAll(async () => {
    app = await startMongoApp();
  });

  afterAll(stopMongoApp);

  const refresh = (refreshToken: string) =>
    request(app).post('/api/v1/auth/refresh').send({ refreshToken });

  it('accepts a token from before device sessions only once, even when sent many times at once', async () => {
    const { id } = await createAccount();
    const legacyToken = jwt.sign({ id }, env.JWT_SECRET, { expiresIn: '7d' });
    const user = await storedUser(id);
    user.refreshToken = legacyToken;
    await user.save();
    await SessionModel.deleteMany({ userId: id });

    const responses = await Promise.all(Array.from({ length: 5 }, () => refresh(legacyToken)));

    expect(responses.map(({ status }) => status).sort()).toEqual([200, 401, 401, 401, 401]);
    expect(await SessionModel.countDocuments({ userId: id })).toBe(1);
  });
});
