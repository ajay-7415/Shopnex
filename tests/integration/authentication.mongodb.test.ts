import type { Application } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { env } from '../../src/config/env';
import { SessionModel } from '../../src/infrastructure/sessions/MongoSessionRepository';
import {
  Account,
  createAccount,
  describeWithReplicaSet,
  signIn,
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

  const me = (accessToken: string) =>
    request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${accessToken}`);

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

  describe('signing a device out', () => {
    let phone: Account;
    let laptop: Awaited<ReturnType<typeof signIn>>;

    beforeEach(async () => {
      phone = await createAccount();
      laptop = await signIn(phone.id);
    });

    const fromPhone = (method: 'post' | 'delete', path: string) =>
      request(app)
        [method](`/api/v1/auth${path}`)
        .set('Authorization', `Bearer ${phone.accessToken}`)
        .expect(200);

    it('stops the access token of that device at once, and of no other', async () => {
      await fromPhone('delete', `/sessions/${laptop.sessionId}`);

      await me(laptop.accessToken).expect(401);
      await me(phone.accessToken).expect(200);
      await fromPhone('post', '/logout');
      await me(phone.accessToken).expect(401);
    });

    it('stops every access token on logout-all', async () => {
      await fromPhone('post', '/logout-all');

      await me(phone.accessToken).expect(401);
      await me(laptop.accessToken).expect(401);
    });

    it('stops every access token when a copied refresh token is used', async () => {
      await refresh(phone.refreshToken).expect(200);
      // Past the moment in which a second browser tab may still send the old token.
      await SessionModel.updateOne(
        { _id: phone.sessionId },
        { lastUsedAt: new Date(Date.now() - 11_000) },
      );
      await refresh(phone.refreshToken).expect(401);

      await me(phone.accessToken).expect(401);
      await me(laptop.accessToken).expect(401);
    });

    it('refuses a token that names the session of another account', async () => {
      const other = await createAccount();
      const mixed = jwt.sign(
        { id: phone.id, email: phone.email, role: 'customer', sid: other.sessionId },
        env.JWT_SECRET,
      );
      await me(mixed).expect(401);
    });
  });
});
