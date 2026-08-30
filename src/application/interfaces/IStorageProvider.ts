export interface UploadResult {
  url: string;
  publicId: string;
  format?: string;
  size?: number;
  width?: number;
  height?: number;
}

export interface IStorageProvider {
  upload(file: Express.Multer.File, folder?: string): Promise<UploadResult>;
  delete(publicId: string): Promise<boolean>;
}
