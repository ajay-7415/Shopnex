import { Router } from 'express';
import { container } from 'tsyringe';
import { CacheController } from '../../controllers/CacheController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import { asyncHandler } from '../../../shared/utils';

const cacheRouter = Router();
const getController = () => container.resolve(CacheController);

// All cache administrative endpoints require admin privileges
cacheRouter.use(authenticate, authorize(UserRole.ADMIN));

cacheRouter.post(
  '/flush',
  asyncHandler((req, res) => getController().flushCache(req, res)),
);

cacheRouter.get(
  '/health',
  asyncHandler((req, res) => getController().getHealth(req, res)),
);

export { cacheRouter };
