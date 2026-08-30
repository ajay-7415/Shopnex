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
