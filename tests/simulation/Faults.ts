import { AsyncLocalStorage } from 'node:async_hooks';
import mongoose, { ClientSession } from 'mongoose';
import Stripe from 'stripe';
import { AppError } from '../../src/shared/errors';
import { NetworkFate } from './FakeStripe';
import { Random } from './Random';
import { Scheduler } from './Scheduler';
import { Violation } from './invariants';

/** Chance of each fault at every point where it can happen. */
export interface FaultRates {
  /** The process dies: nothing after this point runs, and open transactions roll back. */
  crash: number;
  /** MongoDB aborts the transaction and asks the driver to run it again. */
  transientError: number;
  /** Stripe is never reached. */
  stripeUnreachable: number;
  /** Stripe does the work, but its answer is lost. */
  stripeAnswerLost: number;
  stripeRateLimited: number;
}

interface CallContext {
  hasCrashed: boolean;
  isInTransaction: boolean;
}

export type Outcome<T> =
  | { status: 'done'; value: T }
  /** `refused` is a definite no. After the others the caller cannot know what happened. */
  | { status: 'refused' | 'crashed' | 'unavailable'; error: unknown };

class SimulatedCrash extends Error {}

/** Pauses calls at every step so that the scheduler can interleave them, and breaks some. */
export class Faults {
  isActive = true;
  readonly injected: Record<string, number> = {};
  /** Errors that no caller should ever see, such as a duplicate key. */
  readonly surprises: Violation[] = [];
  private readonly context = new AsyncLocalStorage<CallContext>();

  constructor(
    private readonly rates: FaultRates,
    private readonly random: Random,
    private readonly scheduler: Scheduler,
  ) {}

  /** One request or background job, as its own process would run it. */
  async attempt<T>(label: string, call: () => Promise<T>): Promise<Outcome<T>> {
    const context: CallContext = { hasCrashed: false, isInTransaction: false };
    try {
      const value = await this.context.run(context, call);
      this.scheduler.note(`${label} done`);
      return { status: 'done', value };
    } catch (error) {
      const status = context.hasCrashed ? 'crashed' : this.classify(label, error);
      this.scheduler.note(`${label} ${status}`);
      return { status, error };
    }
  }

  async step(label: string): Promise<void> {
    await this.scheduler.turn(label);
    const context = this.context.getStore();
    if (!context) return;
    // A dead process does nothing more, even where the code catches errors.
    if (context.hasCrashed) throw new SimulatedCrash(label);
    if (this.strikes('crash')) {
      context.hasCrashed = true;
      throw new SimulatedCrash(label);
    }
    if (context.isInTransaction && this.strikes('transientError')) {
      const error = new mongoose.mongo.MongoServerError({ message: 'Simulated write conflict' });
      error.addErrorLabel('TransientTransactionError');
      throw error;
    }
  }

  /**
   * Adds a pause at the start of every transaction attempt, and crash points just before
   * and after the commit. Returns a function that removes them.
   */
  watchTransactions(): () => void {
    const { connection } = mongoose;
    const original = connection.transaction;
    const transaction = async <T>(operation: (session: ClientSession) => Promise<T>) => {
      const context = this.context.getStore() ?? { hasCrashed: false, isInTransaction: false };
      try {
        const result = await original.call(connection, async (session) => {
          context.isInTransaction = true;
          await this.step('begin transaction');
          const value = await operation(session);
          await this.step('before commit');
          return value;
        });
        context.isInTransaction = false;
        await this.step('after commit');
        return result as T;
      } finally {
        context.isInTransaction = false;
      }
    };
    connection.transaction = transaction as typeof original;
    return () => {
      connection.transaction = original;
    };
  }

  async stripeRequest(call: string): Promise<NetworkFate> {
    await this.step(`stripe ${call}`);
    if (this.strikes('stripeUnreachable')) return 'unreachable';
    if (this.strikes('stripeAnswerLost')) return 'lost';
    if (this.strikes('stripeRateLimited')) return 'rate-limited';
    return 'ok';
  }

  /** Pauses before every method of `target`. */
  watch<T extends object>(name: string, target: T): T {
    return new Proxy(target, {
      get: (object, property) => {
        const member: unknown = Reflect.get(object, property);
        if (typeof member !== 'function') return member;
        return async (...args: unknown[]) => {
          await this.step(`${name}.${String(property)}`);
          return Reflect.apply(member, object, args);
        };
      },
    });
  }

  private strikes(fault: keyof FaultRates): boolean {
    if (!this.isActive || !this.random.chance(this.rates[fault])) return false;
    this.injected[fault] = (this.injected[fault] ?? 0) + 1;
    this.scheduler.note(fault);
    return true;
  }

  private classify(label: string, error: unknown): 'refused' | 'unavailable' {
    const { StripeConnectionError, StripeRateLimitError, StripeInvalidRequestError } =
      Stripe.errors;
    if (error instanceof StripeConnectionError || error instanceof StripeRateLimitError) {
      return 'unavailable';
    }
    if (!(error instanceof AppError) && !(error instanceof StripeInvalidRequestError)) {
      this.surprises.push({
        rule: 'unexpected-error',
        detail: `${label}: ${error instanceof Error ? error.stack : String(error)}`,
      });
    }
    return 'refused';
  }
}
