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
    buffer: Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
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
      const [sent, folder] = mockStorageProvider.upload.mock.calls[0];
      expect(folder).toBe('products');
      expect(sent.mimetype).toBe('image/jpeg');
      expect(sent.originalname).toMatch(/^[0-9a-f-]{36}\.jpg$/);
    });

    it('rejects a file whose bytes are not an image', async () => {
      const script = { ...mockFile, buffer: Buffer.from('<svg onload="alert(1)"></svg>') };
      await expect(uploadService.uploadImage(script)).rejects.toThrow(ValidationError);
      expect(mockStorageProvider.upload).not.toHaveBeenCalled();
    });

    it('rejects an image whose declared type does not match its bytes', async () => {
      const mislabelled = { ...mockFile, mimetype: 'image/png' };
      await expect(uploadService.uploadImage(mislabelled)).rejects.toThrow(
        'File content does not match its declared image type.',
      );
    });

    it('should throw ValidationError if file is undefined', async () => {
      await expect(uploadService.uploadImage(undefined)).rejects.toThrow(ValidationError);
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
      await expect(uploadService.uploadImages([])).rejects.toThrow(ValidationError);
    });

    it('should throw ValidationError if files array is undefined', async () => {
      await expect(uploadService.uploadImages(undefined)).rejects.toThrow(ValidationError);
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
      await expect(uploadService.deleteImage('')).rejects.toThrow(ValidationError);
    });
  });
});
