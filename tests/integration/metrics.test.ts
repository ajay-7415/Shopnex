import express from 'express';
import request from 'supertest';
import { createApp } from '../../src/app';
import { env } from '../../src/config/env';
import { OrderService } from '../../src/application/services/OrderService';
import { container } from '../../src/container';
import { OrderController } from '../../src/presentation/controllers/OrderController';
import { v1Routes } from '../../src/presentation/routes/v1';
import { AppError, ValidationError } from '../../src/shared/errors';
import { registry } from '../../src/shared/metrics/metrics';

describe('Metrics', () => {
  const token = 'metrics-token-for-tests';
  let app: express.Application;

  const scrape = async (): Promise<string> => {
    const { text } = await request(app)
      .get('/metrics')
      .set('Authorization', `Bearer ${token}`)
      .expect(200)
      .expect('Content-Type', /text\/plain/);
    return text;
  };

  beforeAll(() => {
    env.METRICS_TOKEN = token;
    app = createApp();
  });

  beforeEach(() => registry.resetMetrics());

  afterAll(() => {
    env.METRICS_TOKEN = '';
  });

  it('is off without a token, and refuses callers without the right one', async () => {
    env.METRICS_TOKEN = '';
    await request(createApp()).get('/metrics').expect(404);
    env.METRICS_TOKEN = token;

    await request(app).get('/metrics').expect(401);
    await request(app).get('/metrics').set('Authorization', 'Bearer wrong').expect(401);
  });

  it('labels requests with the route pattern, never with ids or query strings', async () => {
    const id = '507f1f77bcf86cd799439011';
    await request(app).get('/health').expect(200);
    await request(app).get('/api/v1/products/not-an-id?email=casey@example.com').expect(404);
    await request(app).get(`/api/v1/orders/${id}`).expect(401);
    await request(app).get(`/${id}`).expect(404);

    const text = await scrape();

    expect(text).toContain('http_requests_total{method="GET",route="/health",status="200"} 1');
    expect(text).toContain(
      'http_requests_total{method="GET",route="/api/v1/products/:id",status="404"} 1',
    );
    expect(text).toContain(
      'http_requests_total{method="GET",route="/api/v1/orders/*",status="401"} 1',
    );
    expect(text).toContain('http_requests_total{method="GET",route="unmatched",status="404"} 1');
    expect(text).toContain(
      'http_request_duration_seconds_count{method="GET",route="/api/v1/products/:id"} 1',
    );
    expect(text).not.toMatch(/not-an-id|casey|507f1f77/);
  });

  it('knows a pattern for every route', () => {
    const nested = v1Routes.flatMap(([, router]) =>
      router.stack.filter(({ name }) => name === 'router'),
    );

    expect(nested).toEqual([]);
  });

  it('counts placed, rejected and failed checkouts', async () => {
    const createOrder = jest
      .fn()
      .mockResolvedValueOnce({ id: '1' })
      .mockRejectedValueOnce(new ValidationError('Insufficient stock'))
      .mockRejectedValueOnce(new AppError('Unavailable', 503, 'UNAVAILABLE'))
      .mockRejectedValueOnce(new Error('connection lost'));
    const controller = container
      .createChildContainer()
      .registerInstance(OrderService, { createOrder } as unknown as OrderService)
      .resolve(OrderController);
    const req = { user: { id: 'user-1' }, body: {} } as express.Request;
    const res = { status: () => ({ json: () => undefined }) } as unknown as express.Response;

    await controller.createOrder(req, res);
    await expect(controller.createOrder(req, res)).rejects.toThrow('Insufficient stock');
    await expect(controller.createOrder(req, res)).rejects.toThrow('Unavailable');
    await expect(controller.createOrder(req, res)).rejects.toThrow('connection lost');

    const text = await scrape();
    expect(text).toContain('checkouts_total{result="placed"} 1');
    expect(text).toContain('checkouts_total{result="rejected"} 1');
    expect(text).toContain('checkouts_total{result="failed"} 2');
  });
});
