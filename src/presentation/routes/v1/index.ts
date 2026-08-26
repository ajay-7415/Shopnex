import { Router } from 'express';
import { authRouter } from './auth.routes';

const v1Router = Router();

// Mount feature routers
v1Router.use('/auth', authRouter);

export { v1Router };
