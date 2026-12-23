import express from 'express';
import cors from 'cors';
import request from 'supertest';
import { buildCorsOptions } from '../../../src/presentation/middleware/cors.middleware';
import { errorHandler } from '../../../src/shared/errors';

function buildApp(corsOrigin: string, frontendUrl?: string) {
  const app = express();
  app.use(cors(buildCorsOptions(corsOrigin, frontendUrl)));
  app.get('/ping', (_req, res) => {
    res.json({ ok: true });
  });
  app.use(errorHandler);
  return app;
}

describe('buildCorsOptions', () => {
  it('reflects an allowed origin and allows credentials', async () => {
    const res = await request(buildApp('https://shop.example, https://admin.example'))
      .get('/ping')
      .set('Origin', 'https://admin.example')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBe('https://admin.example');
    expect(res.headers['access-control-allow-credentials']).toBe('true');
  });

  it('adds the frontend URL to the allow list', async () => {
    const res = await request(buildApp('https://shop.example', 'https://app.example'))
      .get('/ping')
      .set('Origin', 'https://app.example')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBe('https://app.example');
  });

  it('answers a disallowed origin with 403, not a server error', async () => {
    const res = await request(buildApp('https://shop.example'))
      .get('/ping')
      .set('Origin', 'https://evil.example')
      .expect(403);

    expect(res.body.success).toBe(false);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('never combines a wildcard origin with credentials', async () => {
    const res = await request(buildApp('*'))
      .get('/ping')
      .set('Origin', 'https://anyone.example')
      .expect(200);

    expect(res.headers['access-control-allow-origin']).toBe('*');
    expect(res.headers['access-control-allow-credentials']).toBeUndefined();
  });

  it('lets requests without an Origin header through', async () => {
    await request(buildApp('https://shop.example')).get('/ping').expect(200);
  });

  it('exposes the request id and rate limit headers to browsers', () => {
    const options = buildCorsOptions('https://shop.example');
    expect(options.exposedHeaders).toEqual(expect.arrayContaining(['X-Request-Id', 'Retry-After']));
  });
});
