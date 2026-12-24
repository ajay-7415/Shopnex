import express from 'express';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { InjectionToken } from 'tsyringe';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { env } from '../../src/config/env';
import { UserRole } from '../../src/domain/enums/UserRole';
import { AnalyticsController } from '../../src/presentation/controllers/AnalyticsController';
import { AuditController } from '../../src/presentation/controllers/AuditController';
import { AuthController } from '../../src/presentation/controllers/AuthController';
import { CacheController } from '../../src/presentation/controllers/CacheController';
import { CartController } from '../../src/presentation/controllers/CartController';
import { CategoryController } from '../../src/presentation/controllers/CategoryController';
import { CouponController } from '../../src/presentation/controllers/CouponController';
import { EmailController } from '../../src/presentation/controllers/EmailController';
import { InventoryController } from '../../src/presentation/controllers/InventoryController';
import { JobController } from '../../src/presentation/controllers/JobController';
import { OrderController } from '../../src/presentation/controllers/OrderController';
import { PaymentController } from '../../src/presentation/controllers/PaymentController';
import { PaymentReconciliationController } from '../../src/presentation/controllers/PaymentReconciliationController';
import { ProductController } from '../../src/presentation/controllers/ProductController';
import { ReturnController } from '../../src/presentation/controllers/ReturnController';
import { ReviewController } from '../../src/presentation/controllers/ReviewController';
import { UploadController } from '../../src/presentation/controllers/UploadController';
import { UserController } from '../../src/presentation/controllers/UserController';
import { WishlistController } from '../../src/presentation/controllers/WishlistController';
import { healthRouter } from '../../src/presentation/routes/health.routes';
import { v1Router } from '../../src/presentation/routes/v1';
import { findRoutes, registeredRoutes, ROUTE_POLICIES } from '../support/routePolicies';

const CONTROLLERS: InjectionToken[] = [
  AnalyticsController,
  AuditController,
  AuthController,
  CacheController,
  CartController,
  CategoryController,
  CouponController,
  EmailController,
  InventoryController,
  JobController,
  OrderController,
  PaymentController,
  PaymentReconciliationController,
  ProductController,
  ReturnController,
  ReviewController,
  UploadController,
  UserController,
  WishlistController,
];

/** Stands in for any controller, so a response shows only whether the route let the call through. */
const REACHED = 299;
const openController = new Proxy(
  {},
  {
    get: () => async (_req: express.Request, res: express.Response) => {
      res.sendStatus(REACHED);
    },
  },
);

const users = {
  customer: { id: '64b000000000000000000001', role: UserRole.CUSTOMER, isActive: true },
  seller: { id: '64b000000000000000000002', role: UserRole.SELLER, isActive: true },
  admin: { id: '64b000000000000000000003', role: UserRole.ADMIN, isActive: true },
  superAdmin: { id: '64b000000000000000000004', role: UserRole.SUPER_ADMIN, isActive: true },
  deactivatedAdmin: { id: '64b000000000000000000005', role: UserRole.ADMIN, isActive: false },
};
type Persona = 'anonymous' | keyof typeof users;

describe('Access control on every route', () => {
  let app: express.Application;

  beforeAll(() => {
    for (const controller of CONTROLLERS) container.registerInstance(controller, openController);
    container.registerInstance('AccessUserRepository', {
      findById: async (id: string) => {
        const user = Object.values(users).find((candidate) => candidate.id === id);
        return user && { ...user, email: 'user@example.com', firstName: 'Test' };
      },
    });
    app = createApp();
  });

  /** Says how far a call gets. A 400 comes from input validation, which only runs after the gate. */
  async function call(key: string, persona: Persona): Promise<'401' | '403' | 'allowed'> {
    const [method, path] = key.split(' ');
    const url = '/api/v1' + path.replace(/:\w+/g, '64b0000000000000000000ff');
    const pending = request(app)[method.toLowerCase() as 'get' | 'post' | 'patch' | 'delete'](url);
    if (persona !== 'anonymous') {
      // Every token claims to be a super admin: only the stored role may count.
      const claims = {
        id: users[persona].id,
        email: 'user@example.com',
        role: UserRole.SUPER_ADMIN,
        tokenUse: 'access',
      };
      pending.set('Authorization', `Bearer ${jwt.sign(claims, env.JWT_SECRET)}`);
    }
    const { status } = await pending;
    if (status === 401 || status === 403) return `${status}`;
    if (status === REACHED || status === 400) return 'allowed';
    throw new Error(`${persona} got an unexpected ${status} from ${key}`);
  }

  it('has a declared policy for every registered route, and no stale ones', () => {
    expect(registeredRoutes().sort()).toEqual(Object.keys(ROUTE_POLICIES).sort());
  });

  it('serves no routes from outside the versioned API, except health checks and docs', () => {
    const known = new Set([
      ...findRoutes(v1Router.stack as never),
      ...findRoutes(healthRouter.stack as never),
    ]);
    const others = findRoutes(app.router.stack as never).filter((route) => !known.has(route));
    expect(others.map(({ path }) => path)).toEqual(['/api/docs.json']);
  });

  it.each(Object.entries(ROUTE_POLICIES))('%s follows its policy', async (key, { access }) => {
    const signedIn = access === 'staff' ? '403' : 'allowed';
    const expected: Record<Persona, string> = {
      anonymous: access === 'public' ? 'allowed' : '401',
      deactivatedAdmin: access === 'public' ? 'allowed' : '401',
      customer: signedIn,
      seller: signedIn,
      admin: 'allowed',
      superAdmin: 'allowed',
    };

    const actual: Partial<Record<Persona, string>> = {};
    for (const persona of Object.keys(expected) as Persona[]) {
      actual[persona] = await call(key, persona);
    }
    expect(actual).toEqual(expected);
  });
});
