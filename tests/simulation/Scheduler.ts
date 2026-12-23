import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash } from 'node:crypto';
import { Random } from './Random';

interface Task {
  name: string;
  isWaiting: boolean;
}

interface Turn {
  task: Task;
  label: string;
  resume: () => void;
}

const STALL_MS = 60_000;

/**
 * Runs concurrent tasks one step at a time, in an order chosen by the seed.
 *
 * Every database and Stripe call first waits for its turn. A turn is granted only
 * once all running tasks are waiting for one, so timing never decides who goes next
 * and the same seed replays the same interleaving.
 */
export class Scheduler {
  private readonly current = new AsyncLocalStorage<Task>();
  /** Leaves the transaction of whichever task happens to grant the turn. */
  private readonly outsideTasks = AsyncLocalStorage.snapshot();
  private readonly history = createHash('sha256');
  private waiting: Turn[] = [];
  private lastTask?: Task;
  private running = 0;
  private steps = 0;
  private stallTimer?: NodeJS.Timeout;
  private fail: (error: Error) => void = () => {};

  /**
   * @param stickiness chance that the task that moved last also moves next. High values
   * let transactions finish undisturbed, low values make them collide.
   * @param betweenSteps runs while every task is paused, so it sees no half-finished step.
   */
  constructor(
    private readonly random: Random,
    private readonly stickiness: number,
    private readonly betweenSteps: (step: number) => Promise<void> = async () => {},
  ) {}

  /** Runs the tasks together and returns when all have finished. */
  async run(tasks: Record<string, () => Promise<void>>): Promise<void> {
    const failed = new Promise<never>((_resolve, reject) => {
      this.fail = reject;
    });
    const entries = Object.entries(tasks);
    this.running = entries.length;
    try {
      await Promise.race([
        Promise.all(
          entries.map(([name, body]) =>
            this.start(name, body, () => {
              this.running--;
              this.grantNext();
            }),
          ),
        ),
        failed,
      ]);
    } finally {
      clearTimeout(this.stallTimer);
    }
  }

  /** Waits for a turn. Does nothing outside `run`. */
  async turn(label: string): Promise<void> {
    const task = this.current.getStore();
    if (!task) return;
    if (task.isWaiting) throw new Error(`'${task.name}' made two calls at once at '${label}'`);
    task.isWaiting = true;
    await new Promise<void>((resume) => {
      this.waiting.push({ task, label, resume });
      this.grantNext();
    });
  }

  /** Runs calls of one task side by side, such as a double click. */
  async together<T>(calls: ReadonlyArray<() => Promise<T>>): Promise<T[]> {
    const parent = this.current.getStore();
    if (!parent) return Promise.all(calls.map((call) => call()));
    // The calls take the place of the paused parent. The last one to end gives it back.
    this.running += calls.length - 1;
    let left = calls.length;
    const results = await Promise.allSettled(
      calls.map((call, index) =>
        this.start(`${parent.name}.${index}`, call, () => {
          if (--left === 0) return;
          this.running--;
          this.grantNext();
        }),
      ),
    );
    return results.map((result) => {
      if (result.status === 'rejected') throw result.reason;
      return result.value;
    });
  }

  /** Records a decision, so that a replay which decides differently is noticed. */
  note(decision: string): void {
    this.history.update(`${this.current.getStore()?.name ?? '-'} ${decision}\n`);
  }

  get stepCount(): number {
    return this.steps;
  }

  /** Identifies the exact sequence of steps and decisions so far. */
  fingerprint(): string {
    return this.history.copy().digest('hex').slice(0, 16);
  }

  private async start<T>(name: string, body: () => Promise<T>, onEnd: () => void): Promise<T> {
    try {
      return await this.current.run({ name, isWaiting: false }, body);
    } finally {
      onEnd();
    }
  }

  private grantNext(): void {
    if (this.waiting.length === 0 || this.waiting.length < this.running) return;
    this.grant().catch(this.fail);
  }

  private async grant(): Promise<void> {
    this.steps++;
    await this.outsideTasks(() => this.betweenSteps(this.steps));

    this.waiting.sort((a, b) => (a.task.name < b.task.name ? -1 : 1));
    const stays = this.random.chance(this.stickiness);
    const last = stays ? this.waiting.find(({ task }) => task === this.lastTask) : undefined;
    const turn = last ?? this.random.pick(this.waiting);

    this.waiting = this.waiting.filter((candidate) => candidate !== turn);
    this.lastTask = turn.task;
    turn.task.isWaiting = false;
    this.history.update(`${turn.task.name} ${turn.label}\n`);
    clearTimeout(this.stallTimer);
    this.stallTimer = setTimeout(
      () => this.fail(new Error(`'${turn.task.name}' is stuck after '${turn.label}'`)),
      STALL_MS,
    );
    turn.resume();
  }
}
