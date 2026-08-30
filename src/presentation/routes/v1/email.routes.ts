import { Router } from 'express';
import { container } from 'tsyringe';
import { EmailController } from '../../controllers/EmailController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import { asyncHandler } from '../../../shared/utils';

const emailRouter = Router();
const getController = () => container.resolve(EmailController);

// Admin only test email dispatch
emailRouter.post(
  '/test',
  authenticate,
  authorize(UserRole.ADMIN),
  asyncHandler((req, res) => getController().sendTestEmail(req, res)),
);

export { emailRouter };
