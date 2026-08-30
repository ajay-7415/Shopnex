export interface CacheHealthStatus {
  status: 'healthy' | 'degraded';
  type: 'redis' | 'memory';
  keysCount?: number;
}

export interface ICacheService {
  get<T>(key: string): Promise<T | null>;
  set(key: string, value: any, ttlSeconds?: number): Promise<boolean>;
  del(key: string): Promise<boolean>;
  delPattern(pattern: string): Promise<number>;
  flush(): Promise<boolean>;
  isHealthy(): Promise<CacheHealthStatus>;
}
