import { Router } from 'express';
import { authRouter } from './auth.routes';
import { userRouter } from './user.routes';
import { categoryRouter } from './category.routes';
import { productRouter } from './product.routes';

const v1Router = Router();

// Mount feature routers
v1Router.use('/auth', authRouter);
v1Router.use('/users', userRouter);
v1Router.use('/categories', categoryRouter);
v1Router.use('/products', productRouter);

export { v1Router };

