import { Router } from 'express';
import { container } from 'tsyringe';
import { AuditController } from '../../controllers/AuditController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import { searchAuditLogsSchema } from '../../validators/audit.validator';
import { UserRole } from '../../../domain/enums/UserRole';
import { asyncHandler } from '../../../shared/utils';

const auditRouter = Router();
const getController = () => container.resolve(AuditController);

auditRouter.get(
  '/',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(searchAuditLogsSchema),
  asyncHandler((req, res) => getController().search(req, res)),
);

export { auditRouter };
