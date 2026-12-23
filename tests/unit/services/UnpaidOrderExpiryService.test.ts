import 'reflect-metadata';
import { UnpaidOrderExpiryService } from '../../../src/application/services/UnpaidOrderExpiryService';
import { IOrder } from '../../../src/domain/entities/Order';
import { OrderStatus } from '../../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../../src/domain/enums/PaymentStatus';
import { startUnpaidOrderExpiry } from '../../../src/infrastructure/jobs/unpaidOrderExpiryJob';

describe('Unpaid order expiry', () => {
  const placedBefore = new Date();
  const findById = jest.fn();
  const findUnpaidOnlineIds = jest.fn();
  const cancel = jest.fn();
  let service: UnpaidOrderExpiryService;

  const order = (id: string, overrides: Partial<IOrder> = {}) =>
    ({
      id,
      orderStatus: OrderStatus.PENDING,
      paymentStatus: PaymentStatus.PENDING,
      ...overrides,
    }) as IOrder;

  beforeEach(() => {
    findById.mockImplementation(async (id: string) => order(id));
    findUnpaidOnlineIds.mockResolvedValue([]);
    cancel.mockResolvedValue(undefined);
    service = new UnpaidOrderExpiryService(
      { findById, findUnpaidOnlineIds },
      { cancel },
      { run: (operation) => operation() },
    );
  });

  it('cancels every expired order, one batch after another', async () => {
    const firstBatch = Array.from({ length: 100 }, (_, index) => `order-${index}`);
    findUnpaidOnlineIds.mockResolvedValueOnce(firstBatch).mockResolvedValueOnce(['order-100']);

    await expect(service.cancelOrdersPlacedBefore(placedBefore)).resolves.toBe(101);
    expect(findUnpaidOnlineIds).toHaveBeenLastCalledWith(placedBefore, 100, 'order-99');
  });

  it('stops between orders when asked to', async () => {
    findUnpaidOnlineIds.mockResolvedValueOnce(
      Array.from({ length: 100 }, (_, index) => `order-${index}`),
    );
    const stop = new AbortController();
    cancel.mockResolvedValueOnce(undefined).mockImplementationOnce(async () => stop.abort());

    await expect(service.cancelOrdersPlacedBefore(placedBefore, stop.signal)).resolves.toBe(2);
    expect(findUnpaidOnlineIds).toHaveBeenCalledTimes(1);
  });

  it('skips an order that was paid after the search', async () => {
    findUnpaidOnlineIds.mockResolvedValueOnce(['order-1']);
    findById.mockResolvedValue(order('order-1', { paymentStatus: PaymentStatus.PAID }));

    await expect(service.cancelOrdersPlacedBefore(placedBefore)).resolves.toBe(0);
    expect(cancel).not.toHaveBeenCalled();
  });

  it('carries on when one order cannot be cancelled', async () => {
    findUnpaidOnlineIds.mockResolvedValueOnce(['order-1', 'order-2']);
    cancel.mockRejectedValueOnce(new Error('Checkout is awaiting confirmation'));

    await expect(service.cancelOrdersPlacedBefore(placedBefore)).resolves.toBe(1);
  });

  it('runs on a timer without overlapping and stops cleanly', async () => {
    jest.useFakeTimers({ now: 10 * 60 * 60_000 });
    try {
      let finish = () => {};
      const cancelOrdersPlacedBefore = jest.fn(
        (_before: Date, _signal?: AbortSignal) =>
          new Promise<number>((resolve) => (finish = () => resolve(0))),
      );
      const stop = startUnpaidOrderExpiry({ cancelOrdersPlacedBefore }, 60);

      await jest.advanceTimersByTimeAsync(15 * 60_000);
      expect(cancelOrdersPlacedBefore).toHaveBeenCalledTimes(1);
      const [before, signal] = cancelOrdersPlacedBefore.mock.calls[0];
      expect(before).toEqual(new Date(9 * 60 * 60_000 + 5 * 60_000));
      expect(signal?.aborted).toBe(false);

      let stopped = false;
      const stopping = stop().then(() => (stopped = true));
      expect(signal?.aborted).toBe(true);
      await jest.advanceTimersByTimeAsync(0);
      expect(stopped).toBe(false);
      finish();
      await stopping;

      await jest.advanceTimersByTimeAsync(15 * 60_000);
      expect(cancelOrdersPlacedBefore).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});
