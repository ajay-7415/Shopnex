import 'reflect-metadata';
import { UploadService } from '../../../src/application/services/UploadService';
import { IStorageProvider } from '../../../src/application/interfaces/IStorageProvider';
import { ValidationError } from '../../../src/shared/errors';

describe('UploadService (Unit Tests)', () => {
  let uploadService: UploadService;
  let mockStorageProvider: jest.Mocked<IStorageProvider>;

  const mockFile: Express.Multer.File = {
    fieldname: 'image',
    originalname: 'product-photo.jpg',
    encoding: '7bit',
    mimetype: 'image/jpeg',
    buffer: Buffer.from('fake-image-content'),
    size: 1024,
    stream: null as any,
    destination: '',
    filename: '',
    path: '',
  };

  const mockUploadResult = {
    url: 'https://res.cloudinary.com/demo/image/upload/v1/products/123_abc.jpg',
    publicId: 'products/123_abc',
    format: 'jpg',
    size: 1024,
    width: 800,
    height: 800,
  };

  beforeEach(() => {
    mockStorageProvider = {
      upload: jest.fn(),
      delete: jest.fn(),
    };

    uploadService = new UploadService(mockStorageProvider);
  });

  describe('uploadImage', () => {
    it('should upload a single image successfully', async () => {
      mockStorageProvider.upload.mockResolvedValue(mockUploadResult);

      const result = await uploadService.uploadImage(mockFile, 'products');

      expect(result).toEqual(mockUploadResult);
      expect(mockStorageProvider.upload).toHaveBeenCalledWith(mockFile, 'products');
    });

    it('should throw ValidationError if file is undefined', async () => {
      await expect(uploadService.uploadImage(undefined)).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('uploadImages', () => {
    it('should upload multiple images concurrently', async () => {
      mockStorageProvider.upload.mockResolvedValue(mockUploadResult);

      const result = await uploadService.uploadImages([mockFile, mockFile], 'categories');

      expect(result.count).toBe(2);
      expect(result.files).toHaveLength(2);
      expect(mockStorageProvider.upload).toHaveBeenCalledTimes(2);
    });

    it('should throw ValidationError if files array is empty', async () => {
      await expect(uploadService.uploadImages([])).rejects.toThrow(
        ValidationError,
      );
    });

    it('should throw ValidationError if files array is undefined', async () => {
      await expect(uploadService.uploadImages(undefined)).rejects.toThrow(
        ValidationError,
      );
    });
  });

  describe('deleteImage', () => {
    it('should delete image by publicId', async () => {
      mockStorageProvider.delete.mockResolvedValue(true);

      const result = await uploadService.deleteImage('products/123_abc');

      expect(result).toBe(true);
      expect(mockStorageProvider.delete).toHaveBeenCalledWith('products/123_abc');
    });

    it('should throw ValidationError if publicId is empty', async () => {
      await expect(uploadService.deleteImage('')).rejects.toThrow(
        ValidationError,
      );
    });
  });
});
