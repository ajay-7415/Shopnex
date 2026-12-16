import { injectable } from 'tsyringe';
import { z } from 'zod';
import { IStorageProvider, UploadResult } from '../../application/interfaces/IStorageProvider';
import { env } from '../../config/env';
import { AppError, ExternalServiceError, ValidationError } from '../../shared/errors';

const uploadedImage = z.object({
  secure_url: z.url(),
  public_id: z.string(),
  format: z.string(),
  bytes: z.number(),
  width: z.number(),
  height: z.number(),
});

@injectable()
export class CloudinaryProvider implements IStorageProvider {
  private async request(action: 'upload' | 'destroy', form: FormData): Promise<unknown> {
    const {
      CLOUDINARY_CLOUD_NAME: cloud,
      CLOUDINARY_API_KEY: key,
      CLOUDINARY_API_SECRET: secret,
    } = env;
    if (!cloud || !key || !secret) {
      throw new AppError('Image storage is not configured', 503, 'STORAGE_UNAVAILABLE');
    }

    const credentials = Buffer.from(`${key}:${secret}`).toString('base64');
    try {
      const response = await fetch(
        `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloud)}/image/${action}`,
        {
          method: 'POST',
          headers: { Authorization: `Basic ${credentials}` },
          body: form,
          signal: AbortSignal.timeout(15000),
        },
      );
      if (response.ok) return await response.json();
      await response.body?.cancel();
    } catch {
      throw new ExternalServiceError('Cloudinary', 'Image storage request failed');
    }
    throw new ExternalServiceError('Cloudinary', 'Image storage request failed');
  }

  async upload(file: Express.Multer.File, folder = 'products'): Promise<UploadResult> {
    if (typeof folder !== 'string' || !/^[\w-]+(?:\/[\w-]+)*$/.test(folder)) {
      throw new ValidationError('Invalid image folder');
    }
    const form = new FormData();
    form.set(
      'file',
      new Blob([Uint8Array.from(file.buffer)], { type: file.mimetype }),
      file.originalname,
    );
    form.set('folder', folder);

    const upload = uploadedImage.safeParse(await this.request('upload', form));
    if (!upload.success) {
      throw new ExternalServiceError('Cloudinary', 'Invalid image upload response');
    }
    const {
      secure_url: url,
      public_id: publicId,
      format,
      bytes: size,
      width,
      height,
    } = upload.data;
    return { url, publicId, format, size, width, height };
  }

  async delete(publicId: string): Promise<boolean> {
    const form = new FormData();
    form.set('public_id', publicId);
    form.set('invalidate', 'true');
    const result = z.object({ result: z.string() }).safeParse(await this.request('destroy', form));
    if (!result.success || !['ok', 'not found'].includes(result.data.result)) {
      throw new ExternalServiceError('Cloudinary', 'Image deletion failed');
    }
    return result.data.result === 'ok';
  }
}
