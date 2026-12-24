import { Router } from 'express';
import { authRouter } from './auth.routes';
import { userRouter } from './user.routes';
import { categoryRouter } from './category.routes';
import { productRouter } from './product.routes';
import { cartRouter } from './cart.routes';
import { couponRouter } from './coupon.routes';
import { orderRouter } from './order.routes';
import { paymentRouter } from './payment.routes';
import { paymentReconciliationRouter } from './paymentReconciliation.routes';
import { reviewRouter } from './review.routes';
import { wishlistRouter } from './wishlist.routes';
import { uploadRouter } from './upload.routes';
import { emailRouter } from './email.routes';
import { analyticsRouter } from './analytics.routes';
import { cacheRouter } from './cache.routes';
import { inventoryRouter } from './inventory.routes';
import { jobRouter } from './job.routes';
import { returnRouter } from './return.routes';
import { auditRouter } from './audit.routes';

const v1Router = Router();

export const v1Routes = [
  ['/auth', authRouter],
  ['/users', userRouter],
  ['/categories', categoryRouter],
  ['/products', productRouter],
  ['/cart', cartRouter],
  ['/coupons', couponRouter],
  ['/orders', orderRouter],
  ['/payments', paymentRouter],
  ['/payment-reconciliation', paymentReconciliationRouter],
  ['/reviews', reviewRouter],
  ['/wishlist', wishlistRouter],
  ['/uploads', uploadRouter],
  ['/emails', emailRouter],
  ['/analytics', analyticsRouter],
  ['/cache', cacheRouter],
  ['/inventory', inventoryRouter],
  ['/jobs', jobRouter],
  ['/returns', returnRouter],
  ['/audit-logs', auditRouter],
] as const;

for (const [prefix, router] of v1Routes) v1Router.use(prefix, router);

export { v1Router };
