import express from 'express';
import request from 'supertest';
import { sanitizeMiddleware } from '../../../src/presentation/middleware/sanitize.middleware';
import { errorHandler } from '../../../src/shared/errors';

describe('sanitizeMiddleware', () => {
  const app = express();
  app.use(express.json(), sanitizeMiddleware);
  app.post('/', (req, res) => {
    res.json(req.body);
  });
  app.use(errorHandler);

  const post = (json: string) =>
    request(app).post('/').set('Content-Type', 'application/json').send(json);

  it('removes query operators and dotted paths at every level', async () => {
    const res = await post(
      '{"email":{"$ne":null},"items":[{"$gt":0,"sku":"A"}],"address.city":"X","name":"Ann"}',
    ).expect(200);

    expect(res.body).toEqual({ email: {}, items: [{ sku: 'A' }], name: 'Ann' });
  });

  it.each([
    ['objects', '{"a":', '1', '}'],
    ['arrays', '[', '', ']'],
  ])(
    'refuses %s nested too deeply instead of failing on them',
    async (_kind, open, core, close) => {
      const nested = (depth: number) => open.repeat(depth) + core + close.repeat(depth);

      await post(nested(20)).expect(200);
      const res = await post(nested(10_000)).expect(400);
      expect(res.body.message).toBe('Request body is nested too deeply');
    },
  );
});
