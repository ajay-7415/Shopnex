import { Router } from 'express';
import { container } from 'tsyringe';
import { CouponController } from '../../controllers/CouponController';
import { validate } from '../../middleware/validate.middleware';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  couponQuerySchema,
  createCouponSchema,
  updateCouponSchema,
  validateCouponSchema,
  getCouponParamsSchema,
} from '../../validators/coupon.validator';
import { asyncHandler } from '../../../shared/utils';

const couponRouter = Router();
const getController = () => container.resolve(CouponController);

// ─── Authenticated / Customer Endpoints ─────────────────────────────────────
couponRouter.post(
  '/validate',
  authenticate,
  validate(validateCouponSchema),
  asyncHandler((req, res) => getController().validateCoupon(req, res)),
);

couponRouter.get(
  '/code/:code',
  authenticate,
  asyncHandler((req, res) => getController().getCouponByCode(req, res)),
);

// ─── Admin Endpoints ────────────────────────────────────────────────────────
couponRouter.get(
  '/',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(couponQuerySchema),
  asyncHandler((req, res) => getController().listCoupons(req, res)),
);

couponRouter.get(
  '/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(getCouponParamsSchema),
  asyncHandler((req, res) => getController().getCouponById(req, res)),
);

couponRouter.post(
  '/',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(createCouponSchema),
  asyncHandler((req, res) => getController().createCoupon(req, res)),
);

couponRouter.patch(
  '/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(updateCouponSchema),
  asyncHandler((req, res) => getController().updateCoupon(req, res)),
);

couponRouter.delete(
  '/:id',
  authenticate,
  authorize(UserRole.ADMIN, UserRole.SUPER_ADMIN),
  validate(getCouponParamsSchema),
  asyncHandler((req, res) => getController().deleteCoupon(req, res)),
);

export { couponRouter };
