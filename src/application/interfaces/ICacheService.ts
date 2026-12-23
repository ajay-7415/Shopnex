export interface CacheHealthStatus {
  status: 'healthy' | 'degraded';
  type: 'redis' | 'memory';
  keysCount?: number;
}

export interface ICacheService {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: any, ttlSeconds?: number): Promise<boolean>;
  /**
   * Returns the cached value, or loads and caches it. Callers that ask for a missing
   * key at the same time share one load. A change to the source must `del` the key:
   * a load that was already running then no longer fills the cache with old data.
   */
  getOrLoad<T>(key: string, ttlSeconds: number, load: () => Promise<T>): Promise<T>;
  del(key: string): Promise<boolean>;
  delPattern(pattern: string): Promise<number>;
  flush(): Promise<boolean>;
  isHealthy(): Promise<CacheHealthStatus>;
}
