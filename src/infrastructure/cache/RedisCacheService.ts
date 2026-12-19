import Redis from 'ioredis';
import { injectable } from 'tsyringe';
import { ICacheService, CacheHealthStatus } from '../../application/interfaces/ICacheService';
import { logger } from '../../shared/logger/Logger';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number | null;
}

@injectable()
export class RedisCacheService implements ICacheService {
  private client: Redis | null = null;
  private readonly memoryStore = new Map<string, MemoryCacheEntry>();

  constructor() {
    const host = process.env.REDIS_HOST;
    const port = parseInt(process.env.REDIS_PORT || '6379', 10);
    const password = process.env.REDIS_PASSWORD || undefined;
    const useTls = process.env.REDIS_TLS === 'true';

    if (host && host !== 'localhost' && host !== '127.0.0.1') {
      try {
        this.client = new Redis({
          host,
          port,
          password,
          ...(useTls && { tls: { servername: host } }),
          lazyConnect: true,
          enableOfflineQueue: false,
          maxRetriesPerRequest: 1,
          retryStrategy: () => null, // Do not hang if offline
        });

        this.client
          .connect()
          .then(() => {
            logger.info('Connected to live Redis cluster');
          })
          .catch(() => {
            logger.warn('Redis connection failed; operating with in-memory cache');
          });
      } catch {
        logger.warn('Failed to initialize Redis client; falling back to in-memory store');
      }
    } else {
      logger.info('Operating in self-contained offline in-memory cache mode');
    }
  }

  dispose(): void {
    this.client?.disconnect();
    this.client = null;
    this.memoryStore.clear();
  }

  async get<T>(key: string): Promise<T | null> {
    if (this.client?.status === 'ready') {
      try {
        const raw = await this.client.get(key);
        return raw ? (JSON.parse(raw) as T) : null;
      } catch {
        // Fall back to memory
      }
    }

    const entry = this.memoryStore.get(key);
    if (!entry) return null;

    if (entry.expiresAt && entry.expiresAt < Date.now()) {
      this.memoryStore.delete(key);
      return null;
    }

    try {
      return JSON.parse(entry.value) as T;
    } catch {
      return null;
    }
  }

  async set(key: string, value: any, ttlSeconds: number = 3600): Promise<boolean> {
    const serialized = JSON.stringify(value);

    if (this.client?.status === 'ready') {
      try {
        await this.client.set(key, serialized, 'EX', ttlSeconds);
        return true;
      } catch {
        // Fall back to memory
      }
    }

    const expiresAt = ttlSeconds > 0 ? Date.now() + ttlSeconds * 1000 : null;
    this.memoryStore.set(key, { value: serialized, expiresAt });
    return true;
  }

  async del(key: string): Promise<boolean> {
    if (this.client?.status === 'ready') {
      try {
        await this.client.del(key);
      } catch {
        // Ignore
      }
    }

    this.memoryStore.delete(key);
    return true;
  }

  async delPattern(pattern: string): Promise<number> {
    let count = 0;

    if (this.client?.status === 'ready') {
      try {
        const keys = await this.client.keys(pattern);
        if (keys.length > 0) {
          count = await this.client.del(...keys);
        }
      } catch {
        // Ignore
      }
    }

    // Clear matching memory store keys
    const regex = new RegExp(`^${pattern.replace(/\*/g, '.*')}$`);
    for (const key of this.memoryStore.keys()) {
      if (regex.test(key)) {
        this.memoryStore.delete(key);
        count++;
      }
    }

    return count;
  }

  async flush(): Promise<boolean> {
    if (this.client?.status === 'ready') {
      try {
        await this.client.flushdb();
      } catch {
        // Ignore
      }
    }

    this.memoryStore.clear();
    return true;
  }

  async isHealthy(): Promise<CacheHealthStatus> {
    return {
      status: 'healthy',
      type: this.client?.status === 'ready' ? 'redis' : 'memory',
      keysCount: this.memoryStore.size,
    };
  }
}
