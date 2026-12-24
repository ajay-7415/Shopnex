/**
 * Counts hits for all API processes together. Every method answers null, without a long wait,
 * while the shared store cannot be used, so callers can go on with a count of their own.
 */
export interface IRateLimitCounter {
  /** Adds a hit. The first one starts a window of `windowMs`, after which the count ends. */
  hit(key: string, windowMs: number): Promise<{ hits: number; msLeft: number } | null>;
  /** Takes one hit back. */
  undo(key: string): Promise<number | null>;
  clear(key: string): Promise<number | null>;
}
