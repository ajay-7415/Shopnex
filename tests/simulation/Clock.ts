/** Far ahead, so that the server's own clock never lets a stored record expire. */
const OPENING = Date.UTC(2050, 0, 1);

/**
 * Replaces the time of day during a run. Retry delays and sort orders depend on it, so
 * with real time a slow computer would replay a seed differently than a fast one.
 */
export class Clock {
  private now = OPENING;

  advance(ms: number): void {
    this.now += ms;
  }

  /** Makes `Date` read this clock. Returns a function that restores it. */
  install(): () => void {
    const RealDate = Date;
    globalThis.Date = new Proxy(RealDate, {
      construct: (target, args) =>
        args.length === 0 ? new target(this.now) : Reflect.construct(target, args),
      get: (target, property) =>
        property === 'now' ? () => this.now : Reflect.get(target, property),
    });
    return () => {
      globalThis.Date = RealDate;
    };
  }
}
