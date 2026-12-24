import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { env } from '../../src/config/env';
import { OrderStatus } from '../../src/domain/enums/OrderStatus';
import { PaymentStatus } from '../../src/domain/enums/PaymentStatus';
import { ReturnStatus } from '../../src/domain/entities/ReturnRequest';
import { IReturnRequest } from '../../src/domain/entities/ReturnRequest';

describe('Returns API (Integration)', () => {
  const customerId = '507f1f77bcf86cd799439011';
  const adminId = '507f1f77bcf86cd799439022';
  const orderId = '64b7f9e2c1a2b3c4d5e6f701';
  const productId = '64b7f9e2c1a2b3c4d5e6f702';
  const sign = (id: string, role: string) =>
    jwt.sign({ id, email: `${role}@example.com`, role, tokenUse: 'access' }, env.JWT_SECRET, {
      algorithm: 'HS256',
    });
  const customer = sign(customerId, 'customer');
  const admin = sign(adminId, 'admin');

  const rows = new Map<string, IReturnRequest>();
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    container.registerInstance('IReturnRepository', {
      create: async (data: Omit<IReturnRequest, 'id' | 'createdAt' | 'updatedAt'>) => {
        const row = {
          ...data,
          id: '64b7f9e2c1a2b3c4d5e6f7a1',
          createdAt: new Date(),
          updatedAt: new Date(),
        };
        rows.set(row.id, row);
        return row;
      },
      findById: async (id: string) => rows.get(id) ?? null,
      findByOrderId: async () => [...rows.values()],
      findByUserId: async () => ({ returns: [...rows.values()], total: rows.size }),
      findAll: async () => ({ returns: [...rows.values()], total: rows.size }),
      updateIfStatus: async (id: string, expected: ReturnStatus, data: Partial<IReturnRequest>) => {
        const row = rows.get(id);
        if (!row || row.status !== expected) return null;
        Object.assign(row, data);
        return row;
      },
    });
    container.registerInstance('IOrderRepository', {
      update: async () => null,
      findById: async () => ({
        id: orderId,
        orderNumber: 'ORD-77',
        userId: customerId,
        items: [
          {
            productId,
            variantId: null,
            name: 'Lamp',
            sku: 'L1',
            price: 40,
            quantity: 1,
            itemTotal: 40,
          },
        ],
        paymentMethod: 'stripe',
        paymentStatus: PaymentStatus.PAID,
        orderStatus: OrderStatus.DELIVERED,
        subtotal: 40,
        discount: 0,
        statusHistory: [{ status: OrderStatus.DELIVERED, changedAt: new Date() }],
        updatedAt: new Date(),
      }),
      update: async () => ({}),
    });
    container.registerInstance('IProductRepository', {
      findById: async () => ({ id: productId, stock: 1, variants: [] }),
      updateStock: async () => ({}),
    });
    container.registerInstance('ITransactionRunner', { run: (op: () => Promise<unknown>) => op() });
    app = createApp();
  });

  it('lets a customer request a return on a delivered order', async () => {
    const res = await request(app)
      .post(`/api/v1/returns/orders/${orderId}`)
      .set('Authorization', `Bearer ${customer}`)
      .send({ items: [{ productId, quantity: 1 }], reason: 'DAMAGED', note: 'Broken shade' })
      .expect(201);

    expect(res.body.data).toMatchObject({
      status: 'REQUESTED',
      refundAmount: 40,
      orderNumber: 'ORD-77',
    });
  });

  it('validates the request body', async () => {
    await request(app)
      .post(`/api/v1/returns/orders/${orderId}`)
      .set('Authorization', `Bearer ${customer}`)
      .send({ items: [], reason: 'BECAUSE' })
      .expect(400);
  });

  it('keeps admin actions away from customers', async () => {
    const [id] = rows.keys();
    await request(app)
      .post(`/api/v1/returns/${id}/approve`)
      .set('Authorization', `Bearer ${customer}`)
      .send({})
      .expect(403);
    await request(app)
      .get('/api/v1/returns/admin/all')
      .set('Authorization', `Bearer ${customer}`)
      .expect(403);
  });

  it('lets an admin approve and the customer see the new status', async () => {
    const [id] = rows.keys();
    await request(app)
      .post(`/api/v1/returns/${id}/approve`)
      .set('Authorization', `Bearer ${admin}`)
      .send({ note: 'Ship it back with the label' })
      .expect(200);

    const res = await request(app)
      .get(`/api/v1/returns/${id}`)
      .set('Authorization', `Bearer ${customer}`)
      .expect(200);
    expect(res.body.data.status).toBe('APPROVED');
  });

  it('requires a reason to reject', async () => {
    const [id] = rows.keys();
    await request(app)
      .post(`/api/v1/returns/${id}/reject`)
      .set('Authorization', `Bearer ${admin}`)
      .send({})
      .expect(400);
  });

  it('lists returns for admins', async () => {
    const res = await request(app)
      .get('/api/v1/returns/admin/all?status=APPROVED')
      .set('Authorization', `Bearer ${admin}`)
      .expect(200);
    expect(res.body.data.total).toBe(1);
  });
});
