import { inject, injectable } from 'tsyringe';
import { IStorageProvider } from '../interfaces/IStorageProvider';
import { UploadedFileResponseDto, UploadMultipleResponseDto } from '../dtos/upload.dto';
import { ValidationError } from '../../shared/errors';
import { logger } from '../../shared/logger/Logger';

@injectable()
export class UploadService {
  constructor(
    @inject('IStorageProvider')
    private readonly storageProvider: IStorageProvider,
  ) {}

  async uploadImage(
    file?: Express.Multer.File,
    folder: string = 'products',
  ): Promise<UploadedFileResponseDto> {
    if (!file) {
      throw new ValidationError('Please provide an image file to upload');
    }

    const result = await this.storageProvider.upload(file, folder);
    logger.info(`Uploaded image successfully: ${result.publicId}`);
    return result;
  }

  async uploadImages(
    files?: Express.Multer.File[],
    folder: string = 'products',
  ): Promise<UploadMultipleResponseDto> {
    if (!files || files.length === 0) {
      throw new ValidationError('Please provide at least one image file to upload');
    }

    const results = await Promise.all(
      files.map((file) => this.storageProvider.upload(file, folder)),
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
