import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { EmailJobHandlers } from '../../src/application/jobs/EmailJobHandlers';
import { JobWorker } from '../../src/application/jobs/JobWorker';
import { IEmailService } from '../../src/application/interfaces/IEmailService';
import { IJobStore } from '../../src/application/interfaces/IJobQueue';
import { ITransactionRunner } from '../../src/application/interfaces/ITransactionRunner';
import { IWebhookReceiptStore } from '../../src/application/interfaces/IWebhookReceiptStore';
import { CartService } from '../../src/application/services/CartService';
import { NotificationService } from '../../src/application/services/NotificationService';
import { OrderCancellationService } from '../../src/application/services/OrderCancellationService';
import { OrderService } from '../../src/application/services/OrderService';
import { PaymentReconciliationService } from '../../src/application/services/PaymentReconciliationService';
import { PaymentService } from '../../src/application/services/PaymentService';
import { ReturnService } from '../../src/application/services/ReturnService';
import { UnpaidOrderExpiryService } from '../../src/application/services/UnpaidOrderExpiryService';
import { env } from '../../src/config/env';
import { IJob, JobStatus } from '../../src/domain/entities/Job';
import { ProductStatus } from '../../src/domain/enums/ProductStatus';
import { MongoTransactionRunner } from '../../src/infrastructure/database/MongoTransactionRunner';
import { MongoWebhookReceiptStore } from '../../src/infrastructure/database/MongoWebhookReceiptStore';
import { UserModel } from '../../src/infrastructure/database/models/UserModel';
import { CartRepository } from '../../src/infrastructure/database/repositories/CartRepository';
import { CouponRepository } from '../../src/infrastructure/database/repositories/CouponRepository';
import { OrderRepository } from '../../src/infrastructure/database/repositories/OrderRepository';
import { PaymentReconciliationRepository } from '../../src/infrastructure/database/repositories/PaymentReconciliationRepository';
import { PaymentRepository } from '../../src/infrastructure/database/repositories/PaymentRepository';
import { ProductRepository } from '../../src/infrastructure/database/repositories/ProductRepository';
import { ReturnRepository } from '../../src/infrastructure/database/repositories/ReturnRepository';
import { UserRepository } from '../../src/infrastructure/database/repositories/UserRepository';
import { JobModel } from '../../src/infrastructure/jobs/JobModel';
import { MongoJobStore } from '../../src/infrastructure/jobs/MongoJobStore';
import { StripePaymentLedger } from '../../src/infrastructure/payment/StripePaymentLedger';
import { StripeProvider } from '../../src/infrastructure/payment/StripeProvider';
import { FakeStripe } from './FakeStripe';
import { Faults } from './Faults';
import { Random } from './Random';
import { stockKey, Violation } from './invariants';

const JOB_LEASE_MS = 60 * 60_000;
const YEAR_MS = 365 * 24 * 60 * 60_000;

/**
 * Leaves out the line that buyers of one product form inside a process. Everyone acts as if on a
 * server of their own, so only the database keeps them apart.
 */
const conflictingTransactions: ITransactionRunner = {
  run: (operation) => new MongoTransactionRunner().run(operation),
};

/** Nobody registers or resets a password in the simulation, so such an email would be a bug. */
const accountEmail = async (): Promise<never> => {
  throw new Error('The simulation has no account emails');
};

/** Real parts of the shop that a test can replace, to prove that their protection matters. */
export interface ShopParts {
  transactions: ITransactionRunner;
  webhookReceipts: IWebhookReceiptStore;
  orders: OrderRepository;
  products: ProductRepository;
  coupons: CouponRepository;
  payments: PaymentRepository;
  jobs: MongoJobStore;
}

/** Replaces real parts, to prove that a missing protection is noticed. */
export type Customize = (parts: ShopParts, stripe: FakeStripe) => Partial<ShopParts>;

export interface ShopItem {
  productId: string;
  variantId?: string;
}

/** The shop under test: real services on a real database. Only Stripe and email are fake. */
export class Shop {
  readonly customers = Array.from({ length: 6 }, () => objectId());
  readonly items: ShopItem[] = [];
  /** Rare items that every customer wants. */
  readonly scarceItems: ShopItem[] = [];
  readonly initialStock = new Map<string, number>();
  readonly couponCodes = ['SAVE10', 'ONCE', 'FREE'];
  readonly violations: Violation[] = [];

  readonly orders: OrderRepository;
  readonly stripeProvider: StripeProvider;
  readonly cartService: CartService;
  readonly orderService: OrderService;
  readonly paymentService: PaymentService;
  readonly returnService: ReturnService;
  readonly expiryService: UnpaidOrderExpiryService;
  readonly reconciliation: PaymentReconciliationService;
  private readonly emailHandlers: EmailJobHandlers;
  private readonly jobs: MongoJobStore;
  private readonly finishedJobs = new Set<string>();
  private clockOffsetMs = 0;

  constructor(
    private readonly faults: Faults,
    private readonly random: Random,
    readonly stripe: FakeStripe,
    customize: Customize = () => ({}),
  ) {
    env.STRIPE_SECRET_KEY = 'sk_test_simulation';
    env.STRIPE_WEBHOOK_SECRET = `whsec_${randomUUID()}`;

    const standard: ShopParts = {
      transactions: conflictingTransactions,
      webhookReceipts: new MongoWebhookReceiptStore(),
      orders: new OrderRepository(),
      products: new ProductRepository(),
      coupons: new CouponRepository(),
      payments: new PaymentRepository(),
      jobs: new MongoJobStore(),
    };
    const parts = { ...standard, ...customize(standard, stripe) };

    const { transactions } = parts;
    const orders = faults.watch('orders', parts.orders);
    const products = faults.watch('products', parts.products);
    const coupons = faults.watch('coupons', parts.coupons);
    const payments = faults.watch('payments', parts.payments);
    const carts = faults.watch('carts', new CartRepository());
    const returns = faults.watch('returns', new ReturnRepository());
    this.orders = orders;
    this.jobs = faults.watch('jobs', parts.jobs);

    const client = stripe.createClient();
    this.stripeProvider = new StripeProvider({ client: () => client });
    const notifications = new NotificationService(this.jobs);
    const cancellation = new OrderCancellationService(
      orders,
      products,
      coupons,
      payments,
      this.stripeProvider,
      notifications,
    );
    this.cartService = new CartService(carts, products, transactions);
    this.orderService = new OrderService(
      orders,
      products,
      carts,
      coupons,
      transactions,
      cancellation,
      notifications,
    );
    this.paymentService = new PaymentService(
      payments,
      orders,
      this.stripeProvider,
      parts.webhookReceipts,
      transactions,
      notifications,
    );
    this.returnService = new ReturnService(
      returns,
      orders,
      products,
      payments,
      this.paymentService,
      transactions,
      notifications,
    );
    this.expiryService = new UnpaidOrderExpiryService(orders, cancellation, transactions);
    this.reconciliation = new PaymentReconciliationService(
      new StripePaymentLedger({ client: () => client }),
      new PaymentReconciliationRepository(),
    );
    this.emailHandlers = new EmailJobHandlers(
      this.createMailServer(),
      new UserRepository(),
      orders,
      returns,
      { createPasswordResetToken: accountEmail },
      { createLinkToken: accountEmail },
    );
  }

  /** Empties the database and fills the shelves for about `expectedOrders` orders. */
  async open(expectedOrders: number): Promise<void> {
    await Promise.all(
      Object.values(mongoose.connection.models).map((model) => model.collection.deleteMany({})),
    );
    await UserModel.collection.insertMany(
      this.customers.map((id, index) => ({
        _id: new mongoose.Types.ObjectId(id),
        email: `customer-${index}@example.test`,
        firstName: 'Customer',
        lastName: String(index),
        isActive: true,
      })),
    );

    // A little less than demand, so that shelves run empty before the shop closes.
    const shelf = Math.max(3, Math.round(expectedOrders / 4));
    for (const [index, variantStock] of [[], [], [shelf, shelf], [shelf, shelf]].entries()) {
      await this.addProduct(`ITEM-${index}`, 12.5 + 37 * index, shelf, variantStock);
    }
    await this.addProduct('SCARCE', 249.99, 3, []);
    await this.addProduct('SCARCE-VARIANTS', 89.5, 0, [2, 2]);
    this.scarceItems.push(...this.items.splice(-3));

    const coupons = new CouponRepository();
    const terms = { expiryDate: new Date(Date.now() + YEAR_MS), isActive: true };
    await coupons.create({
      ...terms,
      code: 'SAVE10',
      discountType: 'percentage',
      discountAmount: 10,
      usageLimit: Math.max(3, Math.round(expectedOrders / 10)),
      perUserLimit: 1000,
    });
    await coupons.create({
      ...terms,
      code: 'ONCE',
      discountType: 'fixed',
      discountAmount: 7.77,
      perUserLimit: 1,
    });
    await coupons.create({
      ...terms,
      code: 'FREE',
      discountType: 'percentage',
      discountAmount: 100,
      usageLimit: Math.max(2, Math.round(expectedOrders / 25)),
      perUserLimit: 2,
    });
  }

  /** Delivers an event the way Stripe does: signed, over the public webhook. */
  async deliver(payload: string): Promise<void> {
    const signature = this.stripe
      .createClient()
      .webhooks.generateTestHeaderString({ payload, secret: env.STRIPE_WEBHOOK_SECRET });
    await this.paymentService.handleSignedWebhook(Buffer.from(payload), signature);
  }

  /** One pass of a background worker. */
  async runDueJobs(): Promise<number> {
    const store: IJobStore = Object.assign(Object.create(this.jobs), {
      claimNext: async (now: Date, leaseMs: number) => {
        const job = await this.jobs.claimNext(now, leaseMs);
        if (job && this.finishedJobs.has(job.id)) {
          this.violations.push({ rule: 'email-resent', detail: String(job.dedupeKey) });
        }
        return job;
      },
      complete: async (job: IJob) => {
        await this.jobs.complete(job);
        // A worker that lost its lease finishes nothing, so ask the database.
        const isFinished = await JobModel.exists({ _id: job.id, status: JobStatus.COMPLETED });
        if (isFinished) this.finishedJobs.add(job.id);
      },
    });
    const worker = new JobWorker(store, {
      concurrency: 1,
      leaseMs: JOB_LEASE_MS,
      now: () => new Date(Date.now() + this.clockOffsetMs),
    });
    return this.emailHandlers.registerOn(worker).drain();
  }

  /** Lets job leases run out and makes every retry due. */
  skipAhead(): void {
    this.clockOffsetMs += 2 * JOB_LEASE_MS;
  }

  private async addProduct(
    sku: string,
    price: number,
    stock: number,
    variantStock: readonly number[],
  ): Promise<void> {
    const product = await new ProductRepository().create({
      name: sku,
      slug: sku.toLowerCase(),
      sku,
      price,
      stock: variantStock.length ? variantStock.reduce((sum, value) => sum + value, 0) : stock,
      status: ProductStatus.PUBLISHED,
      isActive: true,
      variants: variantStock.map((quantity, index) => ({
        sku: `${sku}-V${index}`,
        name: `V${index}`,
        price: price + index,
        stock: quantity,
      })),
    });
    const shelves = product.variants.length
      ? product.variants.map(({ id, stock: quantity }) => ({ variantId: id, quantity }))
      : [{ variantId: undefined, quantity: stock }];
    for (const { variantId, quantity } of shelves) {
      this.items.push({ productId: product.id, variantId });
      this.initialStock.set(stockKey(product.id, variantId), quantity);
    }
  }

  private createMailServer(): IEmailService {
    const send = async () => {
      await this.faults.step('mail');
      return !(this.faults.isActive && this.random.chance(0.05));
    };
    return {
      sendEmail: send,
      sendWelcomeEmail: send,
      sendOrderConfirmation: send,
      sendOrderStatusUpdate: send,
      sendPasswordReset: send,
      sendEmailVerification: send,
      sendReturnStatusUpdate: send,
    };
  }
}

export function objectId(): string {
  return new mongoose.Types.ObjectId().toString();
}
