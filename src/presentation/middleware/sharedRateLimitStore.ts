import {
  MemoryStore,
  type ClientRateLimitInfo,
  type Options,
  type Store,
} from 'express-rate-limit';
import { container } from 'tsyringe';
import { IRateLimitCounter } from '../../application/interfaces/IRateLimitCounter';

/**
 * Keeps one count for all API processes.
 *
 * Every hit is also counted in memory. While the shared counter is down or slow, the limit
 * therefore goes on with what this process has already seen instead of starting again at zero,
 * and once the counter is back, the hits of the outage still count.
 */
export class SharedRateLimitStore implements Store {
  readonly localKeys = false;
  private readonly memory = new MemoryStore();
  private windowMs = 0;

  constructor(private readonly name: string) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
    this.memory.init(options);
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const [local, shared] = await Promise.all([
      this.memory.increment(key),
      this.counter.hit(this.sharedKey(key), this.windowMs),
    ]);
    if (!shared || shared.hits < local.totalHits) return local;
    return { totalHits: shared.hits, resetTime: new Date(Date.now() + shared.msLeft) };
  }

  async decrement(key: string): Promise<void> {
    await Promise.all([this.memory.decrement(key), this.counter.undo(this.sharedKey(key))]);
  }

  async resetKey(key: string): Promise<void> {
    await Promise.all([this.memory.resetKey(key), this.counter.clear(this.sharedKey(key))]);
  }

  /** Looked up on use, because the limiters are created before the container is filled. */
  private get counter(): IRateLimitCounter {
    return container.resolve<IRateLimitCounter>('IRateLimitCounter');
  }

  private sharedKey(key: string): string {
    return `${this.name}:${key}`;
  }
}
