import express from 'express';
import request from 'supertest';
import { UserRole } from '../../../src/domain/enums/UserRole';
import { errorHandler } from '../../../src/shared/errors';
import { requireVerifiedEmail } from '../../../src/presentation/middleware/verifiedEmail.middleware';

function buildApp(enabled: boolean, user?: { isEmailVerified?: boolean }) {
  const app = express();
  app.use((req, _res, next) => {
    if (user)
      req.user = {
        id: 'u1',
        email: 'u@example.com',
        firstName: 'Casey',
        role: UserRole.CUSTOMER,
        ...user,
      };
    next();
  });
  app.post(
    '/orders',
    requireVerifiedEmail(() => enabled),
    (_req, res) => {
      res.status(201).json({ ok: true });
    },
  );
  app.use(errorHandler);
  return app;
}

describe('requireVerifiedEmail', () => {
  it('lets everyone through when the setting is off', async () => {
    await request(buildApp(false, { isEmailVerified: false }))
      .post('/orders')
      .expect(201);
  });

  it('lets verified customers check out', async () => {
    await request(buildApp(true, { isEmailVerified: true }))
      .post('/orders')
      .expect(201);
  });

  it('blocks unverified customers with a clear error code', async () => {
    const res = await request(buildApp(true, { isEmailVerified: false }))
      .post('/orders')
      .expect(403);
    expect(res.body.errors[0].code).toBe('EMAIL_NOT_VERIFIED');
  });

  it('requires a signed-in user', async () => {
    await request(buildApp(true)).post('/orders').expect(401);
  });
});
