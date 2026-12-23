import type { Application } from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { EmailJobHandlers } from '../../src/application/jobs/EmailJobHandlers';
import { JobWorker } from '../../src/application/jobs/JobWorker';
import { JOB_TYPES } from '../../src/application/jobs/jobTypes';
import { IEmailService } from '../../src/application/interfaces/IEmailService';
import { IJobStore } from '../../src/application/interfaces/IJobQueue';
import { env } from '../../src/config/env';
import { container } from '../../src/container';
import { UserRole } from '../../src/domain/enums/UserRole';
import { JobModel } from '../../src/infrastructure/jobs/JobModel';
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

  it('resets a password once, by a link whose token is stored nowhere', async () => {
    const account = await createAccount();
    const sent = { sendPasswordReset: jest.fn().mockResolvedValue(true) };
    container.registerInstance('IEmailService', sent as unknown as IEmailService);
    const post = (path: string, body: object) =>
      request(app).post(`/api/v1/auth${path}`).send(body);

    const known = await post('/forgot-password', { email: account.email }).expect(200);
    const unknown = await post('/forgot-password', { email: 'nobody@example.com' }).expect(200);
    expect(unknown.body).toEqual(known.body);

    const queued = await JobModel.find({ type: JOB_TYPES.PASSWORD_RESET_EMAIL }).lean();
    expect(queued.map(({ payload }) => payload)).toEqual([
      { email: account.email },
      { email: 'nobody@example.com' },
    ]);
    const worker = new JobWorker(container.resolve<IJobStore>('IJobStore'));
    await container.resolve(EmailJobHandlers).registerOn(worker).drain();

    expect(sent.sendPasswordReset).toHaveBeenCalledTimes(1);
    const [email, token] = sent.sendPasswordReset.mock.calls[0];
    expect(email).toBe(account.email);
    expect((await storedUser(account.id)).passwordResetToken).not.toBe(token);

    const password = 'NewPassword456!';
    await post('/reset-password', { token, password }).expect(200);
    await post('/reset-password', { token, password }).expect(400);
    await me(account.accessToken).expect(401);
    await post('/login', { email, password: account.password }).expect(401);
    await post('/login', { email, password }).expect(200);
  });

  it('applies a new role, a deactivation and a deletion to tokens already handed out', async () => {
    const boss = await createAccount(UserRole.SUPER_ADMIN);
    const seller = await createAccount(UserRole.ADMIN);
    const asBoss = (method: 'patch' | 'delete', path: string) =>
      request(app)
        [method](`/api/v1/users/${seller.id}${path}`)
        .set('Authorization', `Bearer ${boss.accessToken}`);
    const listUsers = (accessToken: string) =>
      request(app).get('/api/v1/users').set('Authorization', `Bearer ${accessToken}`);

    await listUsers(seller.accessToken).expect(200);
    await asBoss('patch', '/role').send({ role: UserRole.CUSTOMER }).expect(200);
    await listUsers(seller.accessToken).expect(403);

    await asBoss('patch', '/status').send({ isActive: false }).expect(200);
    await me(seller.accessToken).expect(401);
    await refresh(seller.refreshToken).expect(401);
    await asBoss('patch', '/status').send({ isActive: true }).expect(200);
    await me(seller.accessToken).expect(401);
    await refresh(seller.refreshToken).expect(401);

    const again = await signIn(seller.id);
    await asBoss('delete', '').expect((res) => expect(res.status).toBeLessThan(300));
    await me(again.accessToken).expect(401);
    await refresh(again.refreshToken).expect(401);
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
