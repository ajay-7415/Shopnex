import { Router } from 'express';
import { authRouter } from './auth.routes';
import { userRouter } from './user.routes';

const v1Router = Router();

// Mount feature routers
v1Router.use('/auth', authRouter);
v1Router.use('/users', userRouter);

export { v1Router };
