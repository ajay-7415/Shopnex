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
