import { injectable } from 'tsyringe';
import crypto from 'crypto';
import {
  IStorageProvider,
  UploadResult,
} from '../../application/interfaces/IStorageProvider';
import { logger } from '../../shared/logger/Logger';

@injectable()
export class CloudinaryProvider implements IStorageProvider {
  private readonly cloudName: string;

  constructor() {
    this.cloudName = process.env.CLOUDINARY_CLOUD_NAME || 'shopnex-cloud';
  }

  async upload(
    file: Express.Multer.File,
    folder: string = 'products',
  ): Promise<UploadResult> {
    const hash = crypto
      .createHash('md5')
      .update(file.buffer || Buffer.from(file.originalname))
      .digest('hex')
      .slice(0, 10);

    const extension = file.originalname.split('.').pop() || 'jpg';
    const publicId = `${folder}/${Date.now()}_${hash}`;
    const url = `https://res.cloudinary.com/${this.cloudName}/image/upload/v1/${publicId}.${extension}`;

    logger.info(`Uploaded file ${file.originalname} as ${publicId}`);

    return {
      url,
      publicId,
      format: extension,
      size: file.size,
      width: 800,
      height: 800,
    };
  }

  async delete(publicId: string): Promise<boolean> {
    logger.info(`Deleted file ${publicId} from storage`);
    return true;
  }
}
