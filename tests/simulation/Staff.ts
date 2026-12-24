import { IOrder } from '../../src/domain/entities/Order';
import { ReturnReason, ReturnStatus } from '../../src/domain/entities/ReturnRequest';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentMethod } from '../../src/domain/enums/PaymentMethod';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ReturnRequestModel } from '../../src/infrastructure/database/models/ReturnRequestModel';
import { Outcome } from './Faults';
import { Run } from './Run';

interface RefundRequest {
  orderId: string;
  paymentId: string;
  cents: number;
  key: string;
}

function recordRefund({ staffRefunds }: Run, orderId: string, cents: number): void {
  staffRefunds.set(orderId, (staffRefunds.get(orderId) ?? 0) + cents);
}

/** Refunds at Stripe directly, which the shop only learns from a webhook. */
export function refundFromDashboard(run: Run, orderId: string, cents: number): void {
  const { sessions, charges } = run.shop.stripe;
  const session = [...sessions.values()].find(
    (candidate) => candidate.client_reference_id === orderId && candidate.payment_status === 'paid',
  );
  const charge = [...charges.values()].find(
    ({ payment_intent }) => payment_intent === session?.payment_intent,
  );
  if (charge && run.shop.stripe.refundFromDashboard(charge.id, cents)) {
    recordRefund(run, orderId, cents);
  }
}

function isDefiniteNo(outcome: Outcome<unknown>): boolean {
  if (outcome.status !== 'refused') return false;
  return (outcome.error as { code?: string }).code !== 'REFUND_NOT_CONFIRMED';
}

/** Ships orders, handles returns, and refunds. Every refund is retried until it is settled. */
export class Staff {
  private readonly returnIds: string[] = [];
  private readonly unsettledRefunds: RefundRequest[] = [];
  private refundCount = 0;

  constructor(private readonly run: Run) {}

  async work(isOpen: () => boolean): Promise<void> {
    const { random, openOrders, faults } = this.run;
    while (isOpen()) {
      await faults.step('look for work');
      if (this.unsettledRefunds.length > 0 && random.chance(0.5)) await this.settleRefund();
      else if (this.returnIds.length > 0 && random.chance(0.5)) {
        await this.handleReturn(random.pick(this.returnIds));
      } else if (openOrders.length > 0) await this.handleOrder(random.pick(openOrders));
    }
  }

  /** Finishes what is left when the shop closes. Call without faults. */
  async finish(): Promise<void> {
    while (this.unsettledRefunds.length > 0) await this.settleRefund();
    const received = await ReturnRequestModel.find({ status: ReturnStatus.RECEIVED }).lean();
    for (const { _id } of received) await this.refundReturn(String(_id));
  }

  private async handleOrder(orderId: string): Promise<void> {
    const { shop, random, faults } = this.run;
    const found = await faults.attempt('open order', () => shop.orders.findById(orderId));
    if (found.status !== 'done' || !found.value) return;
    const order = found.value;
    const isPaid = order.paymentStatus === PaymentStatus.PAID;
    const isCash = order.paymentMethod === PaymentMethod.CASH_ON_DELIVERY;

    if (order.orderStatus === OrderStatus.REFUNDED) {
      return this.setStatus(order, OrderStatus.CANCELLED);
    }
    if (isPaid && !isCash && order.totalAmount > 0 && random.chance(0.25)) {
      return this.startRefund(order);
    }
    if (order.orderStatus === OrderStatus.DELIVERED) {
      if (random.chance(0.5)) this.returnIds.push(...(await requestReturn(this.run, order)));
      return;
    }
    if (order.orderStatus === OrderStatus.SHIPPED) {
      const comesBack = isCash && random.chance(0.2);
      return this.setStatus(order, comesBack ? OrderStatus.CANCELLED : OrderStatus.DELIVERED);
    }
    if (isPaid || isCash) return this.setStatus(order, OrderStatus.SHIPPED);
  }

  private async setStatus(order: IOrder, status: OrderStatus): Promise<void> {
    const { shop, faults } = this.run;
    await faults.attempt(`set ${status}`, () =>
      shop.orderService.updateOrderStatusAdmin(order.id, { status }),
    );
  }

  private async startRefund(order: IOrder): Promise<void> {
    const { random, faults } = this.run;
    const total = Math.round(order.totalAmount * 100);
    const cents = random.chance(0.5) ? total : random.between(1, total);
    if (random.chance(0.3)) {
      await faults.step('dashboard refund');
      refundFromDashboard(this.run, order.id, cents);
      return;
    }
    // A payment shares the id of its order.
    this.unsettledRefunds.push({
      orderId: order.id,
      paymentId: order.id,
      cents,
      key: `staff-${++this.refundCount}`,
    });
    await this.settleRefund();
  }

  /** Repeats one refund with its own key. Two people may press the button together. */
  private async settleRefund(): Promise<void> {
    const { shop, random, faults, scheduler } = this.run;
    const index = random.between(0, this.unsettledRefunds.length - 1);
    const [request] = this.unsettledRefunds.splice(index, 1);
    const send = () =>
      faults.attempt('refund', () =>
        shop.paymentService.processRefund(
          request.paymentId,
          { amount: request.cents / 100 },
          request.key,
        ),
      );
    const outcomes = await scheduler.together(
      random.chance(this.run.doubleClicks) ? [send, send] : [send],
    );
    if (outcomes.some(({ status }) => status === 'done')) {
      recordRefund(this.run, request.orderId, request.cents);
    } else if (!outcomes.every(isDefiniteNo)) this.unsettledRefunds.push(request);
  }

  private async handleReturn(returnId: string): Promise<void> {
    const { shop, random, faults, scheduler } = this.run;
    const found = await faults.attempt('open return', () =>
      shop.returnService.getForUser('', returnId, true),
    );
    if (found.status !== 'done') return;
    const { status, userId } = found.value;
    const approve = () =>
      faults.attempt('approve', () => shop.returnService.approve(returnId)).then(() => undefined);
    const withdraw = () =>
      faults
        .attempt('withdraw', () => shop.returnService.cancel(userId, returnId))
        .then(() => undefined);
    const receive = () =>
      faults
        .attempt('receive', () => shop.returnService.receive(returnId, random.chance(0.8)))
        .then(() => undefined);
    const refund = () => this.refundReturn(returnId);

    if (status === ReturnStatus.REQUESTED) {
      if (random.chance(0.1)) {
        await faults.attempt('reject', () => shop.returnService.reject(returnId, 'Worn'));
      } else await scheduler.together(random.chance(0.2) ? [approve, withdraw] : [approve]);
    } else if (status === ReturnStatus.APPROVED) {
      await scheduler.together(
        random.chance(this.run.doubleClicks) ? [receive, receive] : [receive],
      );
    } else if (status === ReturnStatus.RECEIVED) {
      await scheduler.together(random.chance(this.run.doubleClicks) ? [refund, refund] : [refund]);
    }
  }

  private async refundReturn(returnId: string): Promise<void> {
    const { shop, faults } = this.run;
    await faults.attempt('refund return', () => shop.returnService.refund(returnId, 'cash desk'));
  }
}

async function requestReturn(run: Run, order: IOrder): Promise<string[]> {
  const { shop, random, faults, scheduler } = run;
  const line = random.pick(order.items);
  const ask = () =>
    faults.attempt('request return', () =>
      shop.returnService.requestReturn(order.userId, order.id, {
        items: [
          {
            productId: line.productId,
            variantId: line.variantId,
            quantity: random.between(1, line.quantity),
          },
        ],
        reason: ReturnReason.NO_LONGER_NEEDED,
      }),
    );
  const outcomes = random.chance(run.doubleClicks)
    ? await scheduler.together([ask, ask])
    : [await ask()];
  return outcomes.flatMap((outcome) => (outcome.status === 'done' ? [outcome.value.id] : []));
}
