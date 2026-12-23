import { logger } from '../../shared/logger/Logger';

/**
 * Repeats a task, skipping a turn while the last one still runs. A failure is logged and the
 * next turn tries again. Returns a function that stops it and waits for the turn in progress.
 */
export function startPeriodicTask(
  name: string,
  intervalMs: number,
  task: (signal: AbortSignal) => Promise<unknown>,
): () => Promise<void> {
  const stop = new AbortController();
  let running: Promise<void> | undefined;

  const timer = setInterval(() => {
    running ??= task(stop.signal)
      .then(() => undefined)
      .catch((err: unknown) => logger.error({ err }, `${name} failed`))
      .finally(() => {
        running = undefined;
      });
  }, intervalMs);
  timer.unref();

  return async () => {
    clearInterval(timer);
    stop.abort();
    await running;
  };
}
