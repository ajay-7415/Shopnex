import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { UploadService } from '../../application/services/UploadService';
import { sendCreated, sendSuccess } from '../../shared/utils/apiResponse';
import { NotFoundError } from '../../shared/errors';
import { UploadFolder } from '../../application/dtos/upload.dto';

@injectable()
export class UploadController {
  constructor(
    @inject(UploadService)
    private readonly uploadService: UploadService,
  ) {}

  uploadSingle = async (req: Request, res: Response): Promise<void> => {
    const folder = req.query.folder as UploadFolder | undefined;
    const result = await this.uploadService.uploadImage(req.file, folder);
    sendCreated(res, result, 'Image uploaded successfully');
  };

  uploadMultiple = async (req: Request, res: Response): Promise<void> => {
    const folder = req.query.folder as UploadFolder | undefined;
    const files = req.files as Express.Multer.File[];
    const result = await this.uploadService.uploadImages(files, folder);
    sendCreated(res, result, 'Images uploaded successfully');
  };

  deleteImage = async (req: Request, res: Response): Promise<void> => {
    const publicId = req.params.publicId as string;
    if (!(await this.uploadService.deleteImage(publicId))) throw new NotFoundError('Image');
    sendSuccess(res, { success: true }, 'Image deleted successfully');
  };
}
