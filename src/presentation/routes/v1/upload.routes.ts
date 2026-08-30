import { Router } from 'express';
import { container } from 'tsyringe';
import { UploadController } from '../../controllers/UploadController';
import { authenticate } from '../../middleware/auth.middleware';
import { authorize } from '../../middleware/rbac.middleware';
import { UserRole } from '../../../domain/enums/UserRole';
import {
  uploadSingle,
  uploadMultiple,
} from '../../middleware/upload.middleware';
import { asyncHandler } from '../../../shared/utils';

const uploadRouter = Router();
const getController = () => container.resolve(UploadController);

// Authenticated users can upload images
uploadRouter.post(
  '/image',
  authenticate,
  uploadSingle,
  asyncHandler((req, res) => getController().uploadSingle(req, res)),
);

uploadRouter.post(
  '/images',
  authenticate,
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
