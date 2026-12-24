import { StripeEvent } from './FakeStripe';
import { Faults } from './Faults';
import { Random } from './Random';
import { Scheduler } from './Scheduler';
import { Shop } from './Shop';

/** What all tasks of one run share. */
export interface Run {
  shop: Shop;
  faults: Faults;
  random: Random;
  scheduler: Scheduler;
  /** Chance that somebody sends the same request twice at once. */
  doubleClicks: number;
  /** Orders that staff can work on, in the order they were placed. */
  openOrders: string[];
  placedOrders: number;
  submittedCarts: Map<string, number>;
  /** Webhooks that were never delivered. */
  lostEvents: StripeEvent[];
  /** Cents refunded outside the returns process, by order. */
  staffRefunds: Map<string, number>;
}
