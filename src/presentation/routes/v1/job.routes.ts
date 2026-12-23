import { Router } from 'express';
import { container } from 'tsyringe';
import { JobController } from '../../controllers/JobController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { listDeadJobsSchema, retryJobSchema } from '../../validators/job.validator';
import { UserRole } from '../../../domain/enums/UserRole';
import { asyncHandler } from '../../../shared/utils';

const jobRouter = Router();
const getController = () => container.resolve(JobController);

jobRouter.use(authenticate, authorize(UserRole.ADMIN));

jobRouter.get(
  '/stats',
  asyncHandler((req, res) => getController().getStats(req, res)),
);

jobRouter.get(
  '/dead',
  validate(listDeadJobsSchema),
  asyncHandler((req, res) => getController().listDead(req, res)),
);

jobRouter.post(
  '/:id/retry',
  validate(retryJobSchema),
  asyncHandler((req, res) => getController().retry(req, res)),
);

export { jobRouter };
