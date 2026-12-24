import { once } from 'node:events';
import { createServer, type AddressInfo, type Server, type Socket } from 'node:net';
import express from 'express';
import Redis from 'ioredis';
import request from 'supertest';
import { env } from '../../../src/config/env';
import { container } from '../../../src/container';
import { RedisRateLimitCounter } from '../../../src/infrastructure/rateLimit/RedisRateLimitCounter';
import { createRateLimiter } from '../../../src/presentation/middleware/rateLimiter.middleware';
import { errorHandler } from '../../../src/shared/errors';

/** Speaks just enough of the Redis protocol for one connection, and can stop answering. */
class FakeRedisServer {
  answersCounts = true;
  counted = 0;
  private readonly hits = new Map<string, number>();
  private readonly sockets = new Set<Socket>();
  private readonly server: Server = createServer((socket) => {
    this.sockets.add(socket);
    socket.on('error', () => undefined);
    // ioredis sends each command whole, and the tests send one count at a time.
    socket.on('data', (data) => {
      for (const command of data.toString().split(/(?=\*\d+\r\n)/)) this.answer(socket, command);
    });
  });

  async start(port = 0): Promise<number> {
    this.server.listen(port);
    await once(this.server, 'listening');
    return (this.server.address() as AddressInfo).port;
  }

  stop(): void {
    this.server.close();
    for (const socket of this.sockets) socket.destroy();
  }

  private answer(socket: Socket, command: string): void {
    // *<parts> $<length> <name> $<length> <argument> ...
    const parts = command.split('\r\n').filter((_part, index) => index % 2 === 0 && index > 0);
    if (parts[0]?.toLowerCase() !== 'eval') {
      const reply = 'redis_version:7.0.0';
      const isInfo = parts[0]?.toLowerCase() === 'info';
      socket.write(isInfo ? `$${reply.length}\r\n${reply}\r\n` : '+OK\r\n');
      return;
    }
    this.counted++;
    if (!this.answersCounts) return;
    const key = command.split('\r\n').find((part) => part.startsWith('rate-limit:'))!;
    const hits = (this.hits.get(key) ?? 0) + 1;
    this.hits.set(key, hits);
    socket.write(`*2\r\n:${hits}\r\n:60000\r\n`);
  }
}

describe('Rate limits shared through Redis', () => {
  const { REDIS_HOST, REDIS_PORT } = env;
  let server: FakeRedisServer;
  let redis: RedisRateLimitCounter;

  const isReady = async (ready: boolean) => {
    const deadline = Date.now() + 10_000;
    while (((await redis.clear('ready?')) !== null) !== ready) {
      if (Date.now() > deadline) throw new Error(`Redis did not become ready=${ready}`);
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
  };

  /** Each app has its own memory, like one more API process. */
  const startProcess = (max = 3, name = 'shared') => {
    const app = express();
    app.use(createRateLimiter({ name, windowMs: 60_000, max, message: 'x', skipInTest: false }));
    app.get('/', (_req, res) => {
      res.json({});
    });
    app.use(errorHandler);
    return async () => (await request(app).get('/')).status;
  };

  beforeEach(async () => {
    server = new FakeRedisServer();
    // Not lower case, because "localhost" means that there is no Redis.
    Object.assign(env, { REDIS_HOST: 'LOCALHOST', REDIS_PORT: await server.start() });
    redis = new RedisRateLimitCounter();
    container.registerInstance('IRateLimitCounter', redis);
    await isReady(true);
  });

  afterEach(() => {
    redis.dispose();
    server.stop();
    Object.assign(env, { REDIS_HOST, REDIS_PORT });
    container.register('IRateLimitCounter', { useToken: RedisRateLimitCounter });
  });

  it('counts the requests to all processes together', async () => {
    const [first, second] = [startProcess(), startProcess()];

    expect([await first(), await second(), await first()]).toEqual([200, 200, 200]);
    expect([await first(), await second()]).toEqual([429, 429]);
  });

  it('keeps different limits apart', async () => {
    const [login, upload] = [startProcess(1, 'login'), startProcess(1, 'upload')];

    expect([await login(), await upload()]).toEqual([200, 200]);
    expect([await login(), await upload()]).toEqual([429, 429]);
  });

  it('goes on from what it has seen when Redis goes down, and still limits', async () => {
    const send = startProcess();
    expect([await send(), await send()]).toEqual([200, 200]);

    server.stop();
    await isReady(false);

    expect([await send(), await send()]).toEqual([200, 429]);
  });

  it('waits once for a Redis that does not answer, then skips it for a while', async () => {
    const send = startProcess();
    server.answersCounts = false;

    const start = Date.now();
    expect([await send(), await send(), await send(), await send()]).toEqual([200, 200, 200, 429]);

    expect(server.counted).toBe(1);
    expect(Date.now() - start).toBeLessThan(2_000);
  });

  it('uses Redis again after the pause and keeps the hits of the outage', async () => {
    const send = startProcess();
    server.answersCounts = false;
    await send();
    await send();
    server.answersCounts = true;
    jest.spyOn(Date, 'now').mockReturnValue(Date.now() + 6_000);

    try {
      expect(await send()).toBe(200);
      expect(server.counted).toBe(2);
      expect(await send()).toBe(429);
    } finally {
      jest.restoreAllMocks();
    }
  });

  it('counts in memory when Redis is not configured', async () => {
    env.REDIS_HOST = 'localhost';
    container.registerInstance('IRateLimitCounter', new RedisRateLimitCounter());
    const send = startProcess(1);

    expect([await send(), await send()]).toEqual([200, 429]);
    expect(server.counted).toBe(0);
  });
});
