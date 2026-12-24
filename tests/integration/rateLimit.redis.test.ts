import { randomUUID } from 'node:crypto';
import { env } from '../../src/config/env';
import { RedisRateLimitCounter } from '../../src/infrastructure/rateLimit/RedisRateLimitCounter';

// Needs a real server, because the counting itself is a script that runs inside Redis.
const url = process.env.SHOPNEX_TEST_REDIS_URL;

(url ? describe : describe.skip)('Rate limit counts in Redis', () => {
  const { REDIS_HOST, REDIS_PORT } = env;
  let processes: RedisRateLimitCounter[];

  beforeAll(async () => {
    const { hostname, port } = new URL(url!);
    // Upper case, because the setting "localhost" means that there is no Redis.
    Object.assign(env, { REDIS_HOST: hostname.toUpperCase(), REDIS_PORT: Number(port || 6379) });
    processes = [new RedisRateLimitCounter(), new RedisRateLimitCounter()];
    for (const counter of processes) {
      const deadline = Date.now() + 10_000;
      while ((await counter.clear(randomUUID())) === null) {
        if (Date.now() > deadline) throw new Error('Redis is not reachable');
        await new Promise((resolve) => setTimeout(resolve, 50));
      }
    }
  });

  afterAll(() => {
    processes?.forEach((counter) => counter.dispose());
    Object.assign(env, { REDIS_HOST, REDIS_PORT });
  });

  it('counts parallel hits from several processes exactly, and lets the window end', async () => {
    const key = randomUUID();
    const hits = await Promise.all(
      Array.from({ length: 40 }, (_, index) => processes[index % 2].hit(key, 1_000)),
    );

    expect(hits.map((hit) => hit!.hits).sort((a, b) => a - b)).toEqual(
      Array.from({ length: 40 }, (_, index) => index + 1),
    );
    for (const hit of hits) {
      expect(hit!.msLeft).toBeGreaterThan(0);
      expect(hit!.msLeft).toBeLessThanOrEqual(1_000);
    }

    await new Promise((resolve) => setTimeout(resolve, 1_200));
    expect(await processes[0].hit(key, 1_000)).toMatchObject({ hits: 1 });
  });

  it('takes hits back and clears a count', async () => {
    const key = randomUUID();
    await processes[0].hit(key, 60_000);
    await processes[0].hit(key, 60_000);
    await processes[1].undo(key);
    expect(await processes[0].hit(key, 60_000)).toMatchObject({ hits: 2 });

    await processes[1].clear(key);
    expect(await processes[0].hit(key, 60_000)).toMatchObject({ hits: 1 });
  });
});
