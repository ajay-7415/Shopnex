import { Router } from 'express';
import { container } from 'tsyringe';
import { ReturnController } from '../../controllers/ReturnController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { validate } from '../../middleware/validate.middleware';
import {
  approveReturnSchema,
  createReturnSchema,
  listReturnsSchema,
  receiveReturnSchema,
  refundReturnSchema,
  rejectReturnSchema,
  returnIdSchema,
} from '../../validators/return.validator';
import { UserRole } from '../../../domain/enums/UserRole';
import { asyncHandler } from '../../../shared/utils';

const returnRouter = Router();
const getController = () => container.resolve(ReturnController);
const admin = authorize(UserRole.ADMIN);

returnRouter.use(authenticate);

// Customer
returnRouter.post(
  '/orders/:orderId',
  validate(createReturnSchema),
  asyncHandler((req, res) => getController().create(req, res)),
);
returnRouter.get(
  '/',
  validate(listReturnsSchema),
  asyncHandler((req, res) => getController().listMine(req, res)),
);

// Admin (before /:id so "admin" is not read as an id)
returnRouter.get(
  '/admin/all',
  admin,
  validate(listReturnsSchema),
  asyncHandler((req, res) => getController().listAll(req, res)),
);

returnRouter.get(
  '/:id',
  validate(returnIdSchema),
  asyncHandler((req, res) => getController().getOne(req, res)),
);
returnRouter.post(
  '/:id/cancel',
  validate(returnIdSchema),
  asyncHandler((req, res) => getController().cancel(req, res)),
);

returnRouter.post(
  '/:id/approve',
  admin,
  validate(approveReturnSchema),
  asyncHandler((req, res) => getController().approve(req, res)),
);
returnRouter.post(
  '/:id/reject',
  admin,
  validate(rejectReturnSchema),
  asyncHandler((req, res) => getController().reject(req, res)),
);
returnRouter.post(
  '/:id/receive',
  admin,
  validate(receiveReturnSchema),
  asyncHandler((req, res) => getController().receive(req, res)),
);
returnRouter.post(
  '/:id/refund',
  admin,
  validate(refundReturnSchema),
  asyncHandler((req, res) => getController().refund(req, res)),
);

export { returnRouter };
