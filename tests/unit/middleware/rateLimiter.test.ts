import express, { NextFunction, Request, Response } from 'express';
import request from 'supertest';
import { UserRole } from '../../../src/domain/enums/UserRole';
import { errorHandler } from '../../../src/shared/errors';
import {
  createRateLimiter,
  rateLimitKey,
} from '../../../src/presentation/middleware/rateLimiter.middleware';

function buildApp(keyBy: 'ip' | 'user', max = 2) {
  const app = express();
  app.use((req: Request, _res: Response, next: NextFunction) => {
    const userId = req.header('x-test-user');
    if (userId)
      req.user = {
        id: userId,
        email: `${userId}@example.com`,
        firstName: 'Casey',
        role: UserRole.CUSTOMER,
      };
    next();
  });
  app.use(
    createRateLimiter({
      name: 'test',
      windowMs: 60_000,
      max,
      message: 'Slow down',
      keyBy,
      skipInTest: false,
    }),
  );
  app.get('/ping', (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe('rateLimiter middleware', () => {
  describe('rateLimitKey', () => {
    it('keys user limiters on the authenticated user id', () => {
      const req = { user: { id: 'u1' }, ip: '10.0.0.1' } as unknown as Request;
      expect(rateLimitKey(req, 'user')).toBe('user:u1');
    });

    it('falls back to the client IP when no user is signed in', () => {
      const req = { ip: '10.0.0.1' } as unknown as Request;
      expect(rateLimitKey(req, 'user')).toBe('ip:10.0.0.1');
    });

    it('ignores the user for IP limiters', () => {
      const req = { user: { id: 'u1' }, ip: '10.0.0.1' } as unknown as Request;
      expect(rateLimitKey(req, 'ip')).toBe('ip:10.0.0.1');
    });

    it('groups IPv6 clients by subnet so one host cannot rotate addresses', () => {
      const a = rateLimitKey({ ip: '2001:db8:1:1::1' } as unknown as Request, 'ip');
      const b = rateLimitKey({ ip: '2001:db8:1:1::2' } as unknown as Request, 'ip');
      expect(a).toBe(b);
    });
  });

  it('returns 429 with the standard error body once the limit is used up', async () => {
    const app = buildApp('ip');
    await request(app).get('/ping').expect(200);
    await request(app).get('/ping').expect(200);
    const res = await request(app).get('/ping').expect(429);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toBe('Slow down');
    expect(res.headers['ratelimit-policy']).toBeDefined();
  });

  it('gives each signed-in account its own bucket', async () => {
    const app = buildApp('user', 1);
    await request(app).get('/ping').set('x-test-user', 'alice').expect(200);
    await request(app).get('/ping').set('x-test-user', 'alice').expect(429);
    await request(app).get('/ping').set('x-test-user', 'bob').expect(200);
  });

  it('does not count requests in the test environment by default', async () => {
    const app = express();
    app.use(createRateLimiter({ name: 'test', windowMs: 60_000, max: 1, message: 'x' }));
    app.get('/ping', (_req, res) => {
      res.json({ ok: true });
    });
    await request(app).get('/ping').expect(200);
    await request(app).get('/ping').expect(200);
  });
});
