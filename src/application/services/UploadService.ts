import { randomUUID } from 'node:crypto';
import { inject, injectable } from 'tsyringe';
import { IStorageProvider } from '../interfaces/IStorageProvider';
import {
  UploadedFileResponseDto,
  UploadFolder,
  UploadMultipleResponseDto,
} from '../dtos/upload.dto';
import { ValidationError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';
import { detectImageType } from '../../shared/utils/imageSignature';

/**
 * Checks the file's real bytes and returns a copy with a server-chosen name and
 * the detected type, so a spoofed Content-Type or a hostile filename never
 * reaches storage.
 */
export function sanitizeImageUpload(file: Express.Multer.File): Express.Multer.File {
  const detected = detectImageType(file.buffer);
  if (!detected) {
    throw new ValidationError(
      'Invalid file type. Only JPEG, PNG, WEBP, and GIF images are allowed.',
    );
  }
  if (file.mimetype !== detected.mime) {
    throw new ValidationError('File content does not match its declared image type.');
  }
  return {
    ...file,
    mimetype: detected.mime,
    originalname: `${randomUUID()}.${detected.ext}`,
  };
}

@injectable()
export class UploadService {
  constructor(
    @inject('IStorageProvider')
    private readonly storageProvider: IStorageProvider,
  ) {}

  async uploadImage(
    file?: Express.Multer.File,
    folder: UploadFolder = 'products',
  ): Promise<UploadedFileResponseDto> {
    if (!file) {
      throw new ValidationError('Please provide an image file to upload');
    }

    const result = await this.storageProvider.upload(sanitizeImageUpload(file), folder);
    logger.info(`Uploaded image successfully: ${result.publicId}`);
    return result;
  }

  async uploadImages(
    files?: Express.Multer.File[],
    folder: UploadFolder = 'products',
  ): Promise<UploadMultipleResponseDto> {
    if (!files || files.length === 0) {
      throw new ValidationError('Please provide at least one image file to upload');
    }

    const safeFiles = files.map(sanitizeImageUpload);
    const results = await Promise.all(
      safeFiles.map((file) => this.storageProvider.upload(file, folder)),
    );

    logger.info(`Uploaded ${results.length} images to ${folder}`);
    return {
      files: results,
      count: results.length,
    };
  }

  async deleteImage(publicId: string): Promise<boolean> {
    if (!publicId || publicId.trim() === '') {
      throw new ValidationError('Public ID is required for asset deletion');
    }

    const result = await this.storageProvider.delete(publicId);
    if (result) logger.info(`Deleted image ${publicId}`);
    return result;
  }
}
