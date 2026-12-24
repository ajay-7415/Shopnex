import request from 'supertest';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { env } from '../../src/config/env';
import { IPaymentLedger } from '../../src/application/interfaces/IPaymentLedger';
import { IReconciliationRun, PaymentMismatchType } from '../../src/domain/entities/PaymentMismatch';

describe('Payment reconciliation API (Integration)', () => {
  const url = '/api/v1/payment-reconciliation';
  const sign = (id: string, role: string) =>
    `Bearer ${jwt.sign({ id, email: `${role}@example.com`, role, tokenUse: 'access' }, env.JWT_SECRET, { algorithm: 'HS256' })}`;
  // The shared test user lookup treats ...022 as an admin and anyone else as a customer.
  const admin = sign('507f1f77bcf86cd799439022', 'admin');
  const customer = sign('507f1f77bcf86cd799439011', 'customer');

  const mismatch = {
    id: 'PAYMENT_NOT_RECORDED:cs_1',
    type: PaymentMismatchType.PAYMENT_NOT_RECORDED,
    stripeSessionId: 'cs_1',
    orderId: 'order-1',
  };
  let run: IReconciliationRun | null = null;
  const search = jest.fn();
  const listCreatedBetween = jest.fn();
  let app: ReturnType<typeof createApp>;

  beforeAll(() => {
    const ledger: IPaymentLedger = { listCreatedBetween, find: async () => null };
    container.registerInstance('IPaymentLedger', ledger);
    container.registerInstance('IPaymentReconciliationRepository', {
      startRun: async (started: IReconciliationRun) => {
        run = started;
        return true;
      },
      finishRun: async (_id: string, result: Partial<IReconciliationRun>) =>
        (run = { ...run!, ...result }),
      findLastRun: async () => run,
      findShopRecords: async () => [],
      findPaidCheckouts: async function* () {},
      findOpenNotSeenSince: async () => [],
      countOpen: async () => 1,
      search,
    });
    app = createApp();
  });

  beforeEach(() => {
    search.mockResolvedValue({ mismatches: [mismatch], total: 21 });
    listCreatedBetween.mockImplementation(async function* () {
      yield [];
    });
  });

  const period = { from: '2026-01-01T00:00:00Z', to: '2026-01-02T00:00:00Z' };

  it('compares a period and shows the result in the report', async () => {
    const started = await request(app)
      .post(`${url}/runs`)
      .set('Authorization', admin)
      .send(period)
      .expect(200);
    expect(started.body.data).toMatchObject({ trigger: 'admin', status: 'COMPLETED', open: 1 });
    expect(listCreatedBetween).toHaveBeenCalledWith(
      new Date(period.from),
      new Date(period.to),
      undefined,
    );

    const report = await request(app)
      .get(`${url}?status=resolved&type=PAYMENT_NOT_RECORDED&page=2`)
      .set('Authorization', admin)
      .expect(200);
    expect(report.body.data).toMatchObject({
      lastRun: { id: started.body.data.id },
      mismatches: [mismatch],
    });
    expect(report.body.meta).toEqual({ page: 2, limit: 20, total: 21, totalPages: 2 });
    expect(search).toHaveBeenCalledWith({
      isOpen: false,
      type: PaymentMismatchType.PAYMENT_NOT_RECORDED,
      page: 2,
      limit: 20,
    });
  });

  it('is for admins only', async () => {
    await request(app).get(url).expect(401);
    await request(app).get(url).set('Authorization', customer).expect(403);
    await request(app).post(`${url}/runs`).set('Authorization', customer).send(period).expect(403);
    expect(listCreatedBetween).not.toHaveBeenCalled();
  });

  it.each([
    ['a missing end', { from: period.from }],
    ['a date without a time zone', { ...period, to: '2026-01-02T00:00:00' }],
    ['a period that ends before it starts', { from: period.to, to: period.from }],
    ['a period of more than a week', { ...period, to: '2026-01-09T00:00:00Z' }],
  ])('refuses %s', async (_name, body) => {
    await request(app).post(`${url}/runs`).set('Authorization', admin).send(body).expect(400);
    expect(listCreatedBetween).not.toHaveBeenCalled();
  });

  it('says so when Stripe cannot be read', async () => {
    listCreatedBetween.mockImplementation(() => {
      throw new Error('socket hang up');
    });
    const failed = await request(app)
      .post(`${url}/runs`)
      .set('Authorization', admin)
      .send(period)
      .expect(502);
    expect(JSON.stringify(failed.body)).not.toContain('socket hang up');
  });
});
