import Redis from 'ioredis';
import { injectable } from 'tsyringe';
import { IRateLimitCounter } from '../../application/interfaces/IRateLimitCounter';
import { env } from '../../config/env';
import { logger } from '../../shared/logger/Logger';

/** Every request waits for its count, so an answer that takes longer is not worth having. */
const COMMAND_TIMEOUT_MS = 100;
/** After a failure, requests skip Redis for this long instead of each waiting for the timeout. */
const PAUSE_MS = 5_000;
const CONNECT_TIMEOUT_MS = 5_000;
const MAX_RECONNECT_DELAY_MS = 30_000;
const KEY_PREFIX = 'rate-limit:';

/** Counts a hit and starts the window in one step, so a count can never be left without an end. */
const COUNT_HIT = `
local hits = redis.call('INCR', KEYS[1])
local ttl = redis.call('PTTL', KEYS[1])
if ttl < 0 then
  ttl = tonumber(ARGV[1])
  redis.call('PEXPIRE', KEYS[1], ttl)
end
return { hits, ttl }`;

/**
 * Counts rate limit hits in Redis. The connection is separate from the cache's, so that slow
 * cache commands cannot delay the counts. As for the cache, a local REDIS_HOST means "no Redis".
 */
@injectable()
export class RedisRateLimitCounter implements IRateLimitCounter {
  private readonly client: Redis | null = null;
  private pausedUntil = 0;
  private failing = false;

  constructor() {
    const host = env.REDIS_HOST;
    if (host === 'localhost' || host === '127.0.0.1') return;

    this.client = new Redis({
      host,
      port: env.REDIS_PORT,
      password: env.REDIS_PASSWORD || undefined,
      ...(env.REDIS_TLS && { tls: { servername: host } }),
      lazyConnect: true,
      enableOfflineQueue: false,
      maxRetriesPerRequest: 0,
      connectTimeout: CONNECT_TIMEOUT_MS,
      commandTimeout: COMMAND_TIMEOUT_MS,
      retryStrategy: (attempt) => Math.min(attempt * 500, MAX_RECONNECT_DELAY_MS),
    });
    this.client.on('error', (error: Error) => this.reportFailure(error));
    // The error listener reports the failure, and retryStrategy tries again.
    this.client.connect().catch(() => {});
  }

  dispose(): void {
    this.client?.disconnect();
  }

  async hit(key: string, windowMs: number): Promise<{ hits: number; msLeft: number } | null> {
    const counted = await this.run(
      (client) =>
        client.eval(COUNT_HIT, 1, KEY_PREFIX + key, windowMs) as Promise<[number, number]>,
    );
    return counted && { hits: counted[0], msLeft: counted[1] };
  }

  undo(key: string): Promise<number | null> {
    return this.run((client) => client.decr(KEY_PREFIX + key));
  }

  clear(key: string): Promise<number | null> {
    return this.run((client) => client.del(KEY_PREFIX + key));
  }

  private async run<T>(command: (client: Redis) => Promise<T>): Promise<T | null> {
    if (this.client?.status !== 'ready' || Date.now() < this.pausedUntil) return null;
    try {
      const result = await command(this.client);
      if (this.failing) logger.info('Rate limits are shared through Redis again');
      this.failing = false;
      return result;
    } catch (error) {
      this.pausedUntil = Date.now() + PAUSE_MS;
      this.reportFailure(error);
      return null;
    }
  }

  /** Logs each outage once. */
  private reportFailure(err: unknown): void {
    if (!this.failing) logger.warn({ err }, 'Redis unavailable; each process counts rate limits');
    this.failing = true;
  }
}
