import { Router } from 'express';
import { container } from 'tsyringe';
import { UserController } from '../../controllers/UserController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  updateProfileSchema,
  createAddressSchema,
  updateAddressSchema,
  addressIdParamSchema,
  userIdParamSchema,
  adminUserQuerySchema,
  updateUserRoleSchema,
  updateUserStatusSchema,
} from '../../validators/user.validator';
import { asyncHandler } from '../../../shared/utils';

const userRouter = Router();
const getController = () => container.resolve(UserController);

// All user routes require authentication
userRouter.use(authenticate);

// ─── Current User Profile ───────────────────────────────────────────────────
userRouter.get(
  '/me',
  asyncHandler((req, res) => getController().getMe(req, res)),
);

userRouter.patch(
  '/me',
  validate(updateProfileSchema),
  asyncHandler((req, res) => getController().updateMe(req, res)),
);

userRouter.delete(
  '/me',
  asyncHandler((req, res) => getController().deactivateMe(req, res)),
);

// ─── Current User Address Book ──────────────────────────────────────────────
userRouter.get(
  '/me/addresses',
  asyncHandler((req, res) => getController().getAddresses(req, res)),
);

userRouter.post(
  '/me/addresses',
  validate(createAddressSchema),
  asyncHandler((req, res) => getController().addAddress(req, res)),
);

userRouter.patch(
  '/me/addresses/:addressId',
  validate(updateAddressSchema),
  asyncHandler((req, res) => getController().updateAddress(req, res)),
);

userRouter.delete(
  '/me/addresses/:addressId',
  validate(addressIdParamSchema),
  asyncHandler((req, res) => getController().deleteAddress(req, res)),
);

userRouter.post(
  '/me/addresses/:addressId/default',
  validate(addressIdParamSchema),
  asyncHandler((req, res) => getController().setDefaultAddress(req, res)),
);

// ─── Admin User Management ──────────────────────────────────────────────────
userRouter.get(
  '/',
  authorize(UserRole.ADMIN),
  validate(adminUserQuerySchema),
  asyncHandler((req, res) => getController().listUsers(req, res)),
);

userRouter.get(
  '/:id',
  authorize(UserRole.ADMIN),
  validate(userIdParamSchema),
  asyncHandler((req, res) => getController().getUserById(req, res)),
);

userRouter.patch(
  '/:id/role',
  authorize(UserRole.ADMIN),
  validate(updateUserRoleSchema),
  asyncHandler((req, res) => getController().updateUserRole(req, res)),
);

userRouter.patch(
  '/:id/status',
  authorize(UserRole.ADMIN),
  validate(updateUserStatusSchema),
  asyncHandler((req, res) => getController().updateUserStatus(req, res)),
);

userRouter.delete(
  '/:id',
  authorize(UserRole.ADMIN),
  validate(userIdParamSchema),
  asyncHandler((req, res) => getController().deleteUser(req, res)),
);

export { userRouter };
