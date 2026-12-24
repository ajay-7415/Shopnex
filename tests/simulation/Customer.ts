import { IOrder } from '../../src/domain/entities/Order';
import { PaymentMethod } from '../../src/domain/enums/PaymentMethod';
import { ValidationError } from '../../src/shared/errors';
import { Outcome } from './Faults';
import { Run } from './Run';
import { objectId, ShopItem } from './Shop';
import { refundFromDashboard } from './Staff';

const SHIPPING_ADDRESS = {
  fullName: 'Test Customer',
  phone: '5550100',
  addressLine1: '1 Test Street',
  city: 'Testville',
  state: 'TS',
  postalCode: '12345',
  country: 'US',
};

/**
 * One device placing orders. It retries after errors, clicks twice, changes its mind,
 * and pays every checkout page it was ever shown.
 */
export class Customer {
  /** Nobody else uses this account, so each of its carts must become exactly one order. */
  private readonly cartAccount = objectId();

  constructor(private readonly run: Run) {}

  async shopUntil(targetOrders: number): Promise<void> {
    const { run } = this;
    // Sold-out shelves refuse many orders, so attempts are limited too.
    for (let tries = 0; run.placedOrders < targetOrders && tries < targetOrders; tries++) {
      await run.faults.step('browse');
      const placed = run.random.chance(0.25) ? await this.orderCart() : await this.orderDirectly();
      if (!placed) continue;
      run.placedOrders++;
      if (placed.paymentMethod === PaymentMethod.STRIPE) await this.checkOut(placed);
      else if (run.random.chance(0.2)) await this.cancel(placed);
      run.openOrders.push(placed.id);
    }
  }

  private async orderDirectly(): Promise<IOrder | undefined> {
    const { shop, random, faults } = this.run;
    const items = new Map<ShopItem, number>();
    for (let lines = random.between(1, 3); lines > 0; lines--) {
      const shelf = random.chance(0.3) ? shop.scarceItems : shop.items;
      items.set(random.pick(shelf), random.between(1, 2));
    }
    const customer = random.pick(shop.customers);
    const outcome = await faults.attempt('place order', () =>
      shop.orderService.createOrder(customer, {
        ...this.terms(),
        items: [...items].map(([item, quantity]) => ({ ...item, quantity })),
      }),
    );
    return outcome.status === 'done' ? outcome.value : undefined;
  }

  /** Fills a cart and submits it, often twice, until the shop gives a definite answer. */
  private async orderCart(): Promise<IOrder | undefined> {
    const { shop, random, faults, scheduler, submittedCarts } = this.run;
    const item = { ...random.pick(shop.items), quantity: 1 };
    const added = await faults.attempt('add to cart', () =>
      shop.cartService.addItem(this.cartAccount, item),
    );
    // The item may be in the cart even if the answer was lost, so look before ordering.
    if (added.status === 'refused') return undefined;
    const cart = await this.untilAnswered('open cart', () =>
      shop.cartService.getCart(this.cartAccount),
    );
    if (cart.status !== 'done' || cart.value.items.length === 0) return undefined;

    const terms = this.terms();
    const submit = () =>
      faults.attempt('order cart', () => shop.orderService.createOrder(this.cartAccount, terms));
    for (;;) {
      const outcomes = random.chance(this.run.doubleClicks)
        ? await scheduler.together([submit, submit])
        : [await submit()];
      const placed = outcomes.find((outcome) => outcome.status === 'done');
      const isEmpty = outcomes.some(
        ({ status, ...rest }) =>
          status === 'refused' &&
          'error' in rest &&
          rest.error instanceof ValidationError &&
          rest.error.message.includes('empty cart'),
      );
      if (placed || isEmpty) {
        submittedCarts.set(this.cartAccount, (submittedCarts.get(this.cartAccount) ?? 0) + 1);
        return placed?.status === 'done' ? placed.value : undefined;
      }
      if (outcomes.every(({ status }) => status === 'refused')) {
        await this.untilAnswered('clear cart', () => shop.cartService.clearCart(this.cartAccount));
        return undefined;
      }
    }
  }

  private terms() {
    const { shop, random } = this.run;
    return {
      shippingAddress: SHIPPING_ADDRESS,
      paymentMethod: random.chance(0.2) ? PaymentMethod.CASH_ON_DELIVERY : PaymentMethod.STRIPE,
      couponCode: random.chance(0.5) ? random.pick(shop.couponCodes) : undefined,
    };
  }

  private async checkOut(order: IOrder): Promise<void> {
    const { shop, random, faults, scheduler } = this.run;
    if (random.chance(0.1)) return;
    if (random.chance(0.1)) return void (await this.cancel(order));

    const pages = new Set<string>();
    const openPage = async () => {
      // The website and the app send customers back to different addresses.
      const home = random.pick(['https://shop.test', 'https://app.shop.test']);
      const outcome = await faults.attempt('open checkout', () =>
        shop.paymentService.createCheckoutSession(order.userId, 'buyer@example.test', {
          orderId: order.id,
          successUrl: `${home}/thanks`,
          cancelUrl: `${home}/cart`,
        }),
      );
      if (outcome.status === 'done') pages.add(outcome.value.sessionId);
    };
    const pay = async () => {
      for (const page of pages) {
        await faults.step('pay');
        if (random.chance(0.15)) shop.stripe.decline(page);
        else if (shop.stripe.pay(page) && random.chance(0.05)) {
          // Support can refund a payment before the shop has even heard of it.
          refundFromDashboard(this.run, order.id, Math.round(order.totalAmount * 100));
        }
      }
    };

    for (let tries = random.between(1, 3); tries > 0; tries--) {
      if (random.chance(this.run.doubleClicks)) await scheduler.together([openPage, openPage]);
      else await openPage();
      if (random.chance(0.15)) {
        await scheduler.together([pay, () => this.cancel(order)]);
      } else {
        await pay();
      }
    }
  }

  private async cancel(order: IOrder): Promise<void> {
    const { shop, faults } = this.run;
    await faults.attempt('cancel order', () =>
      shop.orderService.cancelOrder(order.userId, order.id, {}),
    );
  }

  private async untilAnswered<T>(label: string, call: () => Promise<T>): Promise<Outcome<T>> {
    for (;;) {
      const outcome = await this.run.faults.attempt(label, call);
      if (outcome.status === 'done' || outcome.status === 'refused') return outcome;
    }
  }
}
