import { Router } from 'express';
import { authRouter } from './auth.routes';
import { userRouter } from './user.routes';
import { categoryRouter } from './category.routes';
import { productRouter } from './product.routes';
import { cartRouter } from './cart.routes';
import { couponRouter } from './coupon.routes';
import { orderRouter } from './order.routes';
import { paymentRouter } from './payment.routes';
import { reviewRouter } from './review.routes';
import { wishlistRouter } from './wishlist.routes';
import { uploadRouter } from './upload.routes';
import { emailRouter } from './email.routes';
import { analyticsRouter } from './analytics.routes';
import { cacheRouter } from './cache.routes';
import { inventoryRouter } from './inventory.routes';

const v1Router = Router();

// Mount feature routers
v1Router.use('/auth', authRouter);
v1Router.use('/users', userRouter);
v1Router.use('/categories', categoryRouter);
v1Router.use('/products', productRouter);
v1Router.use('/cart', cartRouter);
v1Router.use('/coupons', couponRouter);
v1Router.use('/orders', orderRouter);
v1Router.use('/payments', paymentRouter);
v1Router.use('/reviews', reviewRouter);
v1Router.use('/wishlist', wishlistRouter);
v1Router.use('/uploads', uploadRouter);
v1Router.use('/emails', emailRouter);
v1Router.use('/analytics', analyticsRouter);
v1Router.use('/cache', cacheRouter);
v1Router.use('/inventory', inventoryRouter);

export { v1Router };
