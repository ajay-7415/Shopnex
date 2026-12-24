import 'reflect-metadata';
import { container } from '../../../src/container';
import { ICacheService } from '../../../src/application/interfaces/ICacheService';
import { RedisCacheService } from '../../../src/infrastructure/cache/RedisCacheService';

describe('RedisCacheService (Unit Tests)', () => {
  let cacheService: RedisCacheService;

  beforeEach(() => {
    cacheService = new RedisCacheService();
  });

  afterEach(() => {
    cacheService.dispose();
  });

  it('shares cache state across separate container resolutions', async () => {
    const writer = container.resolve(RedisCacheService);
    const reader = container.resolve<ICacheService>('ICacheService');

    expect(reader).toBe(writer);
    await writer.set('shared:cache-key', 'value', 60);
    expect(await reader.get('shared:cache-key')).toBe('value');
    await reader.del('shared:cache-key');
  });

  describe('get & set', () => {
    it('should set and get values with TTL', async () => {
      await cacheService.set('test:key', { name: 'Item', price: 99 }, 60);

      const result = await cacheService.get<{ name: string; price: number }>('test:key');
      expect(result).toEqual({ name: 'Item', price: 99 });
    });

    it('should return null for non-existent keys', async () => {
      const result = await cacheService.get('non:existent:key');
      expect(result).toBeNull();
    });
  });

  describe('del', () => {
    it('should remove a single key from cache', async () => {
      await cacheService.set('delete:me', 'value', 60);
      await cacheService.del('delete:me');

      const result = await cacheService.get('delete:me');
      expect(result).toBeNull();
    });
  });

  describe('delPattern', () => {
    it('should delete all keys matching pattern', async () => {
      await cacheService.set('products:1', 'p1', 60);
      await cacheService.set('products:2', 'p2', 60);
      await cacheService.set('categories:1', 'c1', 60);

      const deletedCount = await cacheService.delPattern('products:*');

      expect(deletedCount).toBe(2);
      expect(await cacheService.get('products:1')).toBeNull();
      expect(await cacheService.get('products:2')).toBeNull();
      expect(await cacheService.get('categories:1')).toBe('c1');
    });
  });

  it('treats characters other than * in a pattern literally', async () => {
    await cacheService.set('a.b', 1, 60);
    await cacheService.set('axb', 2, 60);

    await expect(cacheService.delPattern('a.*')).resolves.toBe(1);
    await expect(cacheService.delPattern('(')).resolves.toBe(0);
    expect(await cacheService.get('axb')).toBe(2);
  });

  it('drops the oldest entries when the memory store is full', async () => {
    for (let i = 0; i <= 1000; i++) await cacheService.set(`key:${i}`, i, 60);

    expect(await cacheService.get('key:0')).toBeNull();
    expect(await cacheService.get('key:1000')).toBe(1000);
    expect((await cacheService.isHealthy()).keysCount).toBe(1000);
  });

  describe('getOrLoad', () => {
    it('loads a missing value once for all concurrent callers', async () => {
      const load = jest.fn(async () => ({ total: 3 }));

      const values = await Promise.all(
        Array.from({ length: 20 }, () => cacheService.getOrLoad('totals', 60, load)),
      );
      values.push(await cacheService.getOrLoad('totals', 60, load));

      expect(values).toEqual(Array(21).fill({ total: 3 }));
      expect(load).toHaveBeenCalledTimes(1);
    });

    it('tries again after a failed load', async () => {
      const load = jest.fn().mockRejectedValueOnce(new Error('down')).mockResolvedValue(7);

      await expect(cacheService.getOrLoad('totals', 60, load)).rejects.toThrow('down');
      await expect(cacheService.getOrLoad('totals', 60, load)).resolves.toBe(7);
    });

    it.each([
      ['del', () => cacheService.del('stock')],
      ['delPattern', () => cacheService.delPattern('st*')],
      ['flush', () => cacheService.flush()],
    ])('does not cache a value that was read before a %s', async (_name, invalidate) => {
      let finishRead = (_value: string): void => undefined;
      const slowRead = new Promise<string>((resolve) => (finishRead = resolve));

      const early = cacheService.getOrLoad('stock', 60, () => slowRead);
      await new Promise(setImmediate);
      await invalidate();
      const late = await cacheService.getOrLoad('stock', 60, async () => 'new');
      finishRead('old');

      expect([await early, late]).toEqual(['old', 'new']);
      expect(await cacheService.get('stock')).toBe('new');
    });
  });

  describe('flush', () => {
    it('should remove all keys from the cache store', async () => {
      await cacheService.set('k1', 'v1', 60);
      await cacheService.set('k2', 'v2', 60);

      await cacheService.flush();

      expect(await cacheService.get('k1')).toBeNull();
      expect(await cacheService.get('k2')).toBeNull();
    });
  });

  describe('isHealthy', () => {
    it('should return health status', async () => {
      const health = await cacheService.isHealthy();

      expect(health.status).toBe('healthy');
      expect(['redis', 'memory']).toContain(health.type);
    });
  });
});
