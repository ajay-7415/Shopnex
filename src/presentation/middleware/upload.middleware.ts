import { NextFunction, Request, Response } from 'express';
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

/** Identifies an image by its leading bytes, or returns undefined for anything else. */
function detectImageType(content: Buffer): string | undefined {
  const ascii = content.toString('latin1', 0, 12);
  if (ascii.startsWith('\xff\xd8\xff')) return 'image/jpeg';
  if (ascii.startsWith('\x89PNG\r\n\x1a\n')) return 'image/png';
  if (ascii.startsWith('GIF87a') || ascii.startsWith('GIF89a')) return 'image/gif';
  if (ascii.startsWith('RIFF') && ascii.endsWith('WEBP')) return 'image/webp';
  return undefined;
}

/**
 * The type sent with an upload is chosen by the client, so check the content
 * too. Without this, a script or SVG labelled image/png would be stored.
 */
export function verifyImageContent(req: Request, _res: Response, next: NextFunction): void {
  const files = Array.isArray(req.files) ? req.files : [];
  for (const file of req.file ? [req.file, ...files] : files) {
    const type = detectImageType(file.buffer);
    if (!type) {
      return next(new ValidationError('File content is not a JPEG, PNG, WEBP, or GIF image.'));
    }
    file.mimetype = type;
  }
  next();
}
