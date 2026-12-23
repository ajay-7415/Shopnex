import { ReturnService } from '../../../src/application/services/ReturnService';
import {
  CreateReturnData,
  IReturnRepository,
  ReturnQuery,
} from '../../../src/application/interfaces/IReturnRepository';
import {
  IReturnRequest,
  ReturnReason,
  ReturnStatus,
} from '../../../src/domain/entities/ReturnRequest';
import { OrderStatus } from '../../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../../src/domain/enums/PaymentStatus';
import { PaymentMethod } from '../../../src/domain/enums/PaymentMethod';
import { IOrder } from '../../../src/domain/entities/Order';

class FakeReturnRepository implements IReturnRepository {
  rows = new Map<string, IReturnRequest>();
  private seq = 0;

  async create(data: CreateReturnData) {
    this.seq += 1;
    const row = { ...data, id: `r${this.seq}`, createdAt: new Date(), updatedAt: new Date() };
    this.rows.set(row.id, row);
    return { ...row };
  }
  async findById(id: string) {
    const row = this.rows.get(id);
    return row ? { ...row } : null;
  }
  async findByOrderId(orderId: string) {
    return [...this.rows.values()].filter((row) => row.orderId === orderId);
  }
  async findByUserId(userId: string, query: ReturnQuery) {
    const returns = [...this.rows.values()].filter((row) => row.userId === userId);
    return { returns: returns.slice(0, query.limit), total: returns.length };
  }
  async findAll(query: ReturnQuery) {
    const returns = [...this.rows.values()].filter(
      (row) => !query.status || row.status === query.status,
    );
    return { returns, total: returns.length };
  }
  async updateIfStatus(id: string, expected: ReturnStatus, data: Partial<IReturnRequest>) {
    const row = this.rows.get(id);
    if (!row || row.status !== expected) return null;
    Object.assign(row, data);
    return { ...row };
  }
}

const order: IOrder = {
  id: 'o1',
  orderNumber: 'ORD-1',
  userId: 'u1',
  items: [
    {
      productId: 'p1',
      variantId: null,
      name: 'Mug',
      sku: 'MUG',
      price: 10,
      quantity: 2,
      itemTotal: 20,
    },
  ],
  shippingAddress: {} as IOrder['shippingAddress'],
  paymentMethod: PaymentMethod.STRIPE,
  paymentStatus: PaymentStatus.PAID,
  orderStatus: OrderStatus.DELIVERED,
  subtotal: 20,
  discount: 0,
  shippingFee: 0,
  tax: 0,
  totalAmount: 20,
  statusHistory: [{ status: OrderStatus.DELIVERED, changedAt: new Date() }],
  createdAt: new Date(),
  updatedAt: new Date(),
} as IOrder;

describe('ReturnService', () => {
  let repo: FakeReturnRepository;
  let orders: { findById: jest.Mock; update: jest.Mock };
  let products: { findById: jest.Mock; updateStock: jest.Mock };
  let payments: { findByOrderId: jest.Mock };
  let paymentService: { processRefund: jest.Mock };
  let notifications: { returnStatusChanged: jest.Mock };
  let service: ReturnService;

  const request = () =>
    service.requestReturn('u1', 'o1', {
      items: [{ productId: 'p1', quantity: 1 }],
      reason: ReturnReason.DAMAGED,
      note: 'Cracked handle',
    });

  beforeEach(() => {
    repo = new FakeReturnRepository();
    orders = {
      findById: jest.fn().mockResolvedValue({ ...order }),
      update: jest.fn().mockResolvedValue({ ...order }),
    };
    products = {
      findById: jest.fn().mockResolvedValue({ id: 'p1', stock: 4, variants: [] }),
      updateStock: jest.fn().mockResolvedValue({}),
    };
    payments = {
      findByOrderId: jest.fn().mockResolvedValue({ id: 'pay1', status: PaymentStatus.PAID }),
    };
    paymentService = { processRefund: jest.fn().mockResolvedValue({ refundId: 're_123' }) };
    notifications = { returnStatusChanged: jest.fn().mockResolvedValue(undefined) };
    service = new ReturnService(
      repo,
      orders,
      products,
      payments,
      paymentService,
      { run: (operation) => operation() },
      notifications,
    );
  });

  it('creates a return with a computed refund and tells the customer', async () => {
    const created = await request();
    expect(created).toMatchObject({
      status: ReturnStatus.REQUESTED,
      refundAmount: 10,
      orderNumber: 'ORD-1',
      customerNote: 'Cracked handle',
    });
    expect(created.returnNumber).toMatch(/^RMA-/);
    expect(notifications.returnStatusChanged).toHaveBeenCalledWith(
      created.id,
      ReturnStatus.REQUESTED,
    );
  });

  it('refuses a return on someone else’s order', async () => {
    await expect(
      service.requestReturn('intruder', 'o1', {
        items: [{ productId: 'p1', quantity: 1 }],
        reason: ReturnReason.OTHER,
      }),
    ).rejects.toThrow('You do not own this order');
  });

  it('runs the full card refund flow and restocks on receipt', async () => {
    const created = await request();
    await service.approve(created.id, 'Send it back');
    await service.receive(created.id, true);
    const refunded = await service.refund(created.id);

    expect(products.updateStock).toHaveBeenCalledWith('p1', 5, undefined);
    expect(paymentService.processRefund).toHaveBeenCalledWith(
      'pay1',
      { amount: 10, reason: `Return ${created.returnNumber}` },
      `return_${created.id}`,
    );
    expect(refunded).toMatchObject({
      status: ReturnStatus.REFUNDED,
      refundMethod: 'stripe',
      refundReference: 're_123',
      restocked: true,
    });
    expect(refunded.statusHistory.map((entry) => entry.status)).toEqual([
      ReturnStatus.REQUESTED,
      ReturnStatus.APPROVED,
      ReturnStatus.RECEIVED,
      ReturnStatus.REFUNDED,
    ]);
  });

  it('does not restock when the admin says the goods are not resaleable', async () => {
    const created = await request();
    await service.approve(created.id);
    const received = await service.receive(created.id, false, 'Damaged beyond resale');
    expect(products.updateStock).not.toHaveBeenCalled();
    expect(received.restocked).toBe(false);
  });

  it('records a cash refund with the admin reference', async () => {
    orders.findById.mockResolvedValue({ ...order, paymentMethod: PaymentMethod.CASH_ON_DELIVERY });
    const created = await request();
    await service.approve(created.id);
    await service.receive(created.id, true);

    await expect(service.refund(created.id)).rejects.toThrow(/reference/);
    const refunded = await service.refund(created.id, 'Cash paid at store #12');
    expect(refunded).toMatchObject({
      refundMethod: 'manual',
      refundReference: 'Cash paid at store #12',
    });
    expect(paymentService.processRefund).not.toHaveBeenCalled();
  });

  it('refuses to refund before the goods are received', async () => {
    const created = await request();
    await service.approve(created.id);
    await expect(service.refund(created.id)).rejects.toThrow('cannot move');
    expect(paymentService.processRefund).not.toHaveBeenCalled();
  });

  it('lets the customer cancel only while the return is still requested', async () => {
    const created = await request();
    const cancelled = await service.cancel('u1', created.id);
    expect(cancelled.status).toBe(ReturnStatus.CANCELLED);
    await expect(service.cancel('u1', created.id)).rejects.toThrow('cannot move');
  });

  it('frees the quantity of a cancelled return for a new request', async () => {
    const first = await service.requestReturn('u1', 'o1', {
      items: [{ productId: 'p1', quantity: 2 }],
      reason: ReturnReason.OTHER,
    });
    await expect(request()).rejects.toThrow('at most 0');
    await service.cancel('u1', first.id);
    await expect(request()).resolves.toBeDefined();
  });

  it('stops a second admin from acting on a return that just changed', async () => {
    const created = await request();
    const stale = await repo.findById(created.id);
    await service.approve(created.id);
    jest.spyOn(repo, 'findById').mockResolvedValueOnce(stale);
    await expect(service.reject(created.id, 'Too late')).rejects.toThrow('changed by someone else');
  });

  it('hides another customer’s return but shows it to admins', async () => {
    const created = await request();
    await expect(service.getForUser('intruder', created.id)).rejects.toThrow('do not own');
    await expect(service.getForUser('admin', created.id, true)).resolves.toMatchObject({
      id: created.id,
    });
  });

  it('pages customer and admin lists', async () => {
    await request();
    const mine = await service.listForUser('u1', { limit: 5 });
    expect(mine).toMatchObject({ total: 1, page: 1, limit: 5, totalPages: 1 });
    const all = await service.listAll({ status: ReturnStatus.REQUESTED });
    expect(all.total).toBe(1);
  });

  it('requires a paid card payment to refund', async () => {
    payments.findByOrderId.mockResolvedValue(null);
    const created = await request();
    await service.approve(created.id);
    await service.receive(created.id, false);
    await expect(service.refund(created.id)).rejects.toThrow('no paid card payment');
  });
});
