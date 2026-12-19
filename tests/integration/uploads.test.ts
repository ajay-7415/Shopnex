import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IStorageProvider } from '../../src/application/interfaces/IStorageProvider';
import { UserRole } from '../../src/domain/enums/UserRole';
import { env } from '../../src/config/env';

describe('Upload Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockStorageProvider: jest.Mocked<IStorageProvider>;

  const customerId = '507f1f77bcf86cd799439011';
  const adminId = '507f1f77bcf86cd799439099';

  const customerToken = jwt.sign(
    { id: customerId, email: 'customer@example.com', role: UserRole.CUSTOMER },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const adminToken = jwt.sign(
    { id: adminId, email: 'admin@example.com', role: UserRole.ADMIN },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const mockUploadResult = {
    url: 'https://res.cloudinary.com/demo/image/upload/v1/products/sample.jpg',
    publicId: 'products/sample_123',
    format: 'jpg',
    size: 2048,
    width: 800,
    height: 800,
  };

  beforeAll(() => {
    mockStorageProvider = {
      upload: jest.fn().mockResolvedValue(mockUploadResult),
      delete: jest.fn().mockResolvedValue(true),
    };

    container.registerInstance('IStorageProvider', mockStorageProvider);
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/uploads/image', () => {
    it('should upload a single image with authentication (201)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${customerToken}`)
        .attach(
          'image',
          Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
          'test-image.jpg',
        );

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.url).toBe(mockUploadResult.url);
      expect(response.body.data.publicId).toBe(mockUploadResult.publicId);
    });

    it('should reject unauthenticated upload (401)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .attach(
          'image',
          Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]),
          'test-image.jpg',
        );

      expect(response.status).toBe(401);
    });

    it('should reject non-image file formats (400)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${customerToken}`)
        .attach('image', Buffer.from('console.log("hello")'), 'script.js');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('rejects a script sent with an image Content-Type (400)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${customerToken}`)
        .attach('image', Buffer.from('<html><script>alert(1)</script></html>'), {
          filename: 'evil.png',
          contentType: 'image/png',
        });

      expect(response.status).toBe(400);
      expect(mockStorageProvider.upload).not.toHaveBeenCalled();
    });
  });

  describe('POST /api/v1/uploads/images', () => {
    it('should upload multiple images (201)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/images')
        .set('Authorization', `Bearer ${customerToken}`)
        .attach(
          'images',
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
          'image1.png',
        )
        .attach(
          'images',
          Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d]),
          'image2.png',
        );

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.count).toBe(2);
    });
  });

  describe('DELETE /api/v1/uploads/:publicId', () => {
    it('should allow admin to delete image asset (200)', async () => {
      const response = await request(app)
        .delete('/api/v1/uploads/sample_123')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(mockStorageProvider.delete).toHaveBeenCalledWith('sample_123');
    });

    it('should forbid customer from deleting assets (403)', async () => {
      const response = await request(app)
        .delete('/api/v1/uploads/sample_123')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
    });
  });
});
