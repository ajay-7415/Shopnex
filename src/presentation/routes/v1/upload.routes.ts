import { Router } from 'express';
import { container } from 'tsyringe';
import { UploadController } from '../../controllers/UploadController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import { uploadRateLimiter } from '../../middleware/rateLimiter.middleware';
import {
  uploadSingle,
  uploadMultiple,
  verifyImageContent,
} from '../../middleware/upload.middleware';
import { asyncHandler } from '../../../shared/utils';

const uploadRouter = Router();
const getController = () => container.resolve(UploadController);

// Authenticated users can upload images
uploadRouter.post(
  '/image',
  authenticate,
  uploadRateLimiter,
  uploadSingle,
  verifyImageContent,
  asyncHandler((req, res) => getController().uploadSingle(req, res)),
);

uploadRouter.post(
  '/images',
  authenticate,
  uploadRateLimiter,
  uploadMultiple,
  verifyImageContent,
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
