import Redis from 'ioredis';
import { injectable } from 'tsyringe';
import { ICacheService, CacheHealthStatus } from '../../application/interfaces/ICacheService';
import { logger } from '../../shared/logger/Logger';

interface MemoryCacheEntry {
  value: string;
  expiresAt: number | null;
}

/** Bounds the memory used when Redis is absent. The oldest entries go first. */
const MAX_MEMORY_ENTRIES = 1000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const SCAN_BATCH = 500;
/**
 * A cache slower than this costs more than the query it saves. Without a limit, a Redis
 * that accepts commands but never answers would hold every request that reads the cache.
 */
const COMMAND_TIMEOUT_MS = 250;
const CONNECT_TIMEOUT_MS = 5_000;

@injectable()
export class RedisCacheService implements ICacheService {
  private client: Redis | null = null;
  private connectionFailed = false;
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
          // Commands never wait for this: they use the memory store until Redis is ready.
          connectTimeout: CONNECT_TIMEOUT_MS,
          commandTimeout: COMMAND_TIMEOUT_MS,
          retryStrategy: (attempt) => Math.min(attempt * 500, MAX_RECONNECT_DELAY_MS),
        });

        this.client.on('ready', () => {
          // Entries saved during the outage may be older than what Redis now holds.
          this.memoryStore.clear();
          this.connectionFailed = false;
          logger.info('Connected to Redis');
        });
        // Without a listener, ioredis prints every failed attempt. Log each outage once.
        this.client.on('error', (err: Error) => {
          if (this.connectionFailed) return;
          this.connectionFailed = true;
          logger.warn({ err }, 'Redis unavailable; operating with in-memory cache');
        });
        // The error listener reports the failure, and retryStrategy tries again.
        this.client.connect().catch(() => {});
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
    this.memoryStore.delete(key);
    this.memoryStore.set(key, { value: serialized, expiresAt });
    if (this.memoryStore.size > MAX_MEMORY_ENTRIES) {
      const oldest = this.memoryStore.keys().next();
      if (!oldest.done) this.memoryStore.delete(oldest.value);
    }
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
        // SCAN and UNLINK work in small steps. KEYS would block Redis for every client.
        let cursor = '0';
        do {
          const [next, keys] = await this.client.scan(
            cursor,
            'MATCH',
            pattern,
            'COUNT',
            SCAN_BATCH,
          );
          if (keys.length > 0) count += await this.client.unlink(...keys);
          cursor = next;
        } while (cursor !== '0');
      } catch {
        // Ignore
      }
    }

    // Clear matching memory store keys
    const regex = new RegExp(
      `^${pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*')}$`,
    );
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
    const connected = this.client?.status === 'ready';
    return {
      status: this.client && !connected ? 'degraded' : 'healthy',
      type: connected ? 'redis' : 'memory',
      keysCount: this.memoryStore.size,
    };
  }
}
