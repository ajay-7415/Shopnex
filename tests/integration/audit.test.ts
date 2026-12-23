import { once } from 'node:events';
import { request as httpRequest, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { env } from '../../src/config/env';
import { InMemoryAuditLogRepository } from '../../src/infrastructure/audit/InMemoryAuditLogRepository';

describe('Staff audit trail (Integration)', () => {
  const sign = (id: string, role: string) =>
    jwt.sign({ id, email: `${role}@example.com`, role, tokenUse: 'access' }, env.JWT_SECRET, {
      algorithm: 'HS256',
    });
  // The shared test user lookup treats ...022 as an admin and anyone else as a customer.
  const admin = sign('507f1f77bcf86cd799439022', 'admin');
  const customer = sign('507f1f77bcf86cd799439011', 'customer');
  const cache = { flush: async () => undefined, isHealthy: async () => ({ healthy: true }) };
  const repo = new InMemoryAuditLogRepository();
  let app: ReturnType<typeof createApp>;

  const flush = () => new Promise((resolve) => setImmediate(resolve));

  beforeAll(() => {
    container.registerInstance('IAuditLogRepository', repo);
    container.registerInstance('ICacheService', cache);
    app = createApp();
  });

  beforeEach(() => {
    repo.logs.length = 0;
  });

  it('records a successful admin change with the route pattern and a redacted body', async () => {
    await request(app)
      .post('/api/v1/cache/flush')
      .set('Authorization', `Bearer ${admin}`)
      .set('X-Request-Id', 'trace-123')
      .send({ reason: 'stale prices', password: 'should-not-be-kept' })
      .expect(200);
    await flush();

    expect(repo.logs).toHaveLength(1);
    expect(repo.logs[0]).toMatchObject({
      actorId: '507f1f77bcf86cd799439022',
      actorRole: 'admin',
      action: 'POST /api/v1/cache/flush',
      resourceType: 'cache',
      statusCode: 200,
      requestId: 'trace-123',
      changes: { reason: 'stale prices', password: '[REDACTED]' },
    });
  });

  it('records a change even if the client disconnects before the answer', async () => {
    let finishFlush!: () => void;
    const flushStarted = new Promise<void>((started) => {
      container.registerInstance('ICacheService', {
        flush: () =>
          new Promise<void>((done) => {
            finishFlush = done;
            started();
          }),
      });
    });
    const server = app.listen(0, '127.0.0.1');
    try {
      await once(server, 'listening');
      const disconnected = new Promise<void>((resolve) => {
        server.once('request', (_req, res: ServerResponse) => res.once('close', resolve));
      });
      const { port } = server.address() as AddressInfo;
      const client = httpRequest({
        host: '127.0.0.1',
        port,
        method: 'POST',
        path: '/api/v1/cache/flush',
        headers: { authorization: `Bearer ${admin}` },
      });
      client.on('error', () => undefined);
      client.end();

      await flushStarted;
      client.destroy();
      await disconnected;
      finishFlush();
      await flush();
    } finally {
      server.close();
      container.registerInstance('ICacheService', cache);
    }

    expect(repo.logs.map(({ action }) => action)).toEqual(['POST /api/v1/cache/flush']);
  });

  it('ignores reads, failed requests and customers', async () => {
    await request(app).get('/api/v1/cache/health').set('Authorization', `Bearer ${admin}`);
    await request(app).post('/api/v1/cache/flush').set('Authorization', `Bearer ${customer}`);
    await request(app).post('/api/v1/cache/flush');
    await flush();

    expect(repo.logs).toHaveLength(0);
  });

  it('lets admins search the trail', async () => {
    await request(app).post('/api/v1/cache/flush').set('Authorization', `Bearer ${admin}`).send({});
    await flush();

    const res = await request(app)
      .get('/api/v1/audit-logs?resourceType=cache')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(res.body.data.total).toBe(1);
    expect(res.body.data.logs[0].action).toBe('POST /api/v1/cache/flush');
  });

  it('hides the trail from customers', async () => {
    await request(app)
      .get('/api/v1/audit-logs')
      .set('Authorization', `Bearer ${customer}`)
      .expect(403);
  });

  it('rejects a bad date filter', async () => {
    await request(app)
      .get('/api/v1/audit-logs?from=not-a-date')
      .set('Authorization', `Bearer ${admin}`)
      .expect(400);
  });
});
