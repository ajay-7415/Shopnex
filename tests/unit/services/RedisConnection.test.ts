import 'reflect-metadata';
import { EventEmitter } from 'events';
import type { RedisCacheService } from '../../../src/infrastructure/cache/RedisCacheService';

class FakeRedis extends EventEmitter {
  static latest: FakeRedis;
  status = 'connecting';
  connect = jest.fn().mockRejectedValue(new Error('ECONNREFUSED'));
  get = jest.fn();
  scan = jest.fn();
  unlink = jest.fn();
  disconnect = jest.fn();

  constructor(
    readonly options: { retryStrategy: (attempt: number) => number | null; commandTimeout: number },
  ) {
    super();
    FakeRedis.latest = this;
  }

  becomeReady(): void {
    this.status = 'ready';
    this.emit('ready');
  }
}

jest.mock('ioredis', () => ({
  __esModule: true,
  default: function (options: FakeRedis['options']) {
    return new FakeRedis(options);
  },
}));

describe('RedisCacheService with a Redis server', () => {
  const originalHost = process.env.REDIS_HOST;
  let cache: RedisCacheService;
  let redis: FakeRedis;

  beforeEach(async () => {
    // The shared setup file has already loaded the service with the real client.
    jest.resetModules();
    const { RedisCacheService } =
      await import('../../../src/infrastructure/cache/RedisCacheService');
    process.env.REDIS_HOST = 'redis.test';
    cache = new RedisCacheService();
    redis = FakeRedis.latest;
  });

  afterEach(() => {
    cache.dispose();
    if (originalHost === undefined) delete process.env.REDIS_HOST;
    else process.env.REDIS_HOST = originalHost;
  });

  it('keeps trying to reconnect, with a bounded delay', () => {
    expect(redis.options.retryStrategy(1)).toBe(500);
    expect(redis.options.retryStrategy(10_000)).toBe(30_000);
  });

  it('reports a degraded cache until Redis is ready', async () => {
    redis.emit('error', new Error('ECONNREFUSED'));
    await expect(cache.isHealthy()).resolves.toMatchObject({ status: 'degraded', type: 'memory' });

    redis.becomeReady();
    await expect(cache.isHealthy()).resolves.toMatchObject({ status: 'healthy', type: 'redis' });
  });

  it('drops entries saved during an outage once Redis is back', async () => {
    await cache.set('products:1', 'old', 60);
    redis.becomeReady();
    redis.status = 'reconnecting';

    await expect(cache.get('products:1')).resolves.toBeNull();
  });

  it('treats a Redis that does not answer in time as a miss', async () => {
    redis.becomeReady();
    // ioredis rejects a command like this once commandTimeout has passed.
    expect(redis.options.commandTimeout).toBeLessThanOrEqual(500);
    redis.get.mockRejectedValue(new Error('Command timed out'));

    await expect(cache.get('totals')).resolves.toBeNull();
  });

  it('deletes matching keys in batches', async () => {
    redis.becomeReady();
    redis.scan.mockResolvedValueOnce(['7', ['products:1', 'products:2']]);
    redis.scan.mockResolvedValueOnce(['3', []]);
    redis.scan.mockResolvedValueOnce(['0', ['products:3']]);
    redis.unlink.mockImplementation(async (...keys: string[]) => keys.length);

    await expect(cache.delPattern('products:*')).resolves.toBe(3);
    expect(redis.scan).toHaveBeenLastCalledWith('3', 'MATCH', 'products:*', 'COUNT', 500);
  });
});
