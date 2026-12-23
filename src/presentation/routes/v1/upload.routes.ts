import { Router } from 'express';
import { container } from 'tsyringe';
import { UploadController } from '../../controllers/UploadController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import { uploadSingle, uploadMultiple } from '../../middleware/upload.middleware';
import { validate } from '../../middleware/validate.middleware';
import { uploadImageSchema } from '../../validators/upload.validator';
import { uploadRateLimiter } from '../../middleware/rateLimiter.middleware';
import { asyncHandler } from '../../../shared/utils';

const uploadRouter = Router();
const getController = () => container.resolve(UploadController);

// Only products and categories have images, and only admins edit those.
uploadRouter.post(
  '/image',
  authenticate,
  authorize(UserRole.ADMIN),
  uploadRateLimiter,
  validate(uploadImageSchema),
  uploadSingle,
  asyncHandler((req, res) => getController().uploadSingle(req, res)),
);

uploadRouter.post(
  '/images',
  authenticate,
  authorize(UserRole.ADMIN),
  uploadRateLimiter,
  validate(uploadImageSchema),
  uploadMultiple,
  asyncHandler((req, res) => getController().uploadMultiple(req, res)),
);

// Admin only: Delete asset
uploadRouter.delete(
  '/:publicId',
  authenticate,
  authorize(UserRole.ADMIN),
  asyncHandler((req, res) => getController().deleteImage(req, res)),
);

export { uploadRouter };
