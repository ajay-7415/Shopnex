/** The only places images are used, and so the only folders they may be stored in. */
export const UPLOAD_FOLDERS = ['products', 'categories'] as const;
export type UploadFolder = (typeof UPLOAD_FOLDERS)[number];

export interface UploadedFileResponseDto {
  url: string;
  publicId: string;
  format?: string;
  size?: number;
  width?: number;
  height?: number;
}

export interface UploadMultipleResponseDto {
  files: UploadedFileResponseDto[];
  count: number;
}
