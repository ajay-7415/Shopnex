import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { env } from '../../src/config/env';
import { InMemoryJobStore } from '../../src/infrastructure/jobs/InMemoryJobStore';
import { JobWorker } from '../../src/application/jobs/JobWorker';

describe('Job queue admin endpoints (Integration)', () => {
  const store = new InMemoryJobStore();
  const adminToken = jwt.sign(
    {
      id: '507f1f77bcf86cd799439022',
      email: 'admin@example.com',
      role: 'admin',
      tokenUse: 'access',
    },
    env.JWT_SECRET,
    { algorithm: 'HS256' },
  );
  const customerToken = jwt.sign(
    {
      id: '507f1f77bcf86cd799439011',
      email: 'c@example.com',
      role: 'customer',
      tokenUse: 'access',
    },
    env.JWT_SECRET,
    { algorithm: 'HS256' },
  );
  let app: ReturnType<typeof createApp>;
  let deadId: string;

  beforeAll(async () => {
    container.registerInstance('IJobStore', store);
    app = createApp();

    await store.enqueue('email.welcome', { userId: 'u1' });
    const dead = await store.enqueue(
      'email.unknown',
      { secret: 'reset-token' },
      { maxAttempts: 1 },
    );
    deadId = dead.id;
    await new JobWorker(store, { now: () => new Date(Date.now() + 1000) }).drain();
  });

  it('shows queue counts to admins', async () => {
    const res = await request(app)
      .get('/api/v1/jobs/stats')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(res.body.data).toEqual({ pending: 0, processing: 0, completed: 0, dead: 2 });
  });

  it('refuses customers', async () => {
    await request(app)
      .get('/api/v1/jobs/stats')
      .set('Authorization', `Bearer ${customerToken}`)
      .expect(403);
  });

  it('lists dead jobs with their error', async () => {
    const res = await request(app)
      .get('/api/v1/jobs/dead?limit=10')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(res.body.data).toHaveLength(2);
    expect(res.body.data[0].lastError).toMatch(/No handler/);
  });

  it('replays a dead job', async () => {
    const res = await request(app)
      .post(`/api/v1/jobs/${deadId}/retry`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(res.body.data).toMatchObject({ id: deadId, status: 'PENDING' });
  });

  it('returns 404 for a job that is not dead', async () => {
    await request(app)
      .post('/api/v1/jobs/does-not-exist/retry')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);
  });

  it('rejects an out-of-range limit', async () => {
    await request(app)
      .get('/api/v1/jobs/dead?limit=1000')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(400);
  });
});
