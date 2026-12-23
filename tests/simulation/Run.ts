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
  /** Orders that staff can work on, in the order they were placed. */
  openOrders: string[];
  placedOrders: number;
  submittedCarts: Map<string, number>;
  /** Cents refunded outside the returns process, by order. */
  staffRefunds: Map<string, number>;
}
