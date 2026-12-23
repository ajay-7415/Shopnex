import multer from 'multer';
import { CONSTANTS } from '../../config/constants';
import { ValidationError } from '../../shared/errors';

const ALLOWED_MIME_TYPES: readonly string[] = CONSTANTS.ALLOWED_IMAGE_TYPES;

const storage = multer.memoryStorage();

const fileFilter = (_req: any, file: Express.Multer.File, cb: multer.FileFilterCallback) => {
  if (ALLOWED_MIME_TYPES.includes(file.mimetype)) {
    cb(null, true);
  } else {
    cb(new ValidationError('Invalid file type. Only JPEG, PNG, WEBP, and GIF images are allowed.'));
  }
};

export const uploadMiddleware = multer({
  storage,
  limits: {
    fileSize: CONSTANTS.MAX_FILE_SIZE,
    fields: 0,
    files: 5,
  },
  fileFilter,
});

export const uploadSingle = uploadMiddleware.single('image');
export const uploadMultiple = uploadMiddleware.array('images', 5);
