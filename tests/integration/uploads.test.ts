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

  const jpeg = Buffer.from('ffd8ffe000104a4649460001', 'hex');
  const png = Buffer.from('89504e470d0a1a0a0000000d', 'hex');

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
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', jpeg, 'test-image.jpg');

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.url).toBe(mockUploadResult.url);
      expect(response.body.data.publicId).toBe(mockUploadResult.publicId);
    });

    it('should reject unauthenticated upload (401)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .attach('image', jpeg, 'test-image.jpg');

      expect(response.status).toBe(401);
    });

    it.each(['<svg onload="alert(1)"></svg>', '', 'GIF'])(
      'rejects content that is not an image, whatever its name says: %j',
      async (content) => {
        const response = await request(app)
          .post('/api/v1/uploads/image')
          .set('Authorization', `Bearer ${adminToken}`)
          .attach('image', Buffer.from(content), 'photo.png');

        expect(response.status).toBe(400);
        expect(mockStorageProvider.upload).not.toHaveBeenCalled();
      },
    );

    it('returns 413 for a file over the size limit', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', Buffer.concat([jpeg, Buffer.alloc(5 * 1024 * 1024)]), 'big.jpg');

      expect(response.status).toBe(413);
    });

    it('returns 400 for a file in an unexpected field', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('avatar', jpeg, 'photo.jpg');

      expect(response.status).toBe(400);
    });

    it('should reject non-image file formats (400)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', Buffer.from('console.log("hello")'), 'script.js');

      expect(response.status).toBe(400);
      expect(response.body.success).toBe(false);
    });

    it('rejects a script sent with an image Content-Type (400)', async () => {
      const response = await request(app)
        .post('/api/v1/uploads/image')
        .set('Authorization', `Bearer ${adminToken}`)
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
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('images', png, 'image1.png')
        .attach('images', png, 'image2.png');

      expect(response.status).toBe(201);
      expect(response.body.success).toBe(true);
      expect(response.body.data.count).toBe(2);
    });
  });

  it.each(['image', 'images'])('lets only admins upload to /uploads/%s (403)', async (path) => {
    await request(app)
      .post(`/api/v1/uploads/${path}`)
      .set('Authorization', `Bearer ${customerToken}`)
      .attach(path, jpeg, 'photo.jpg')
      .expect(403);

    expect(mockStorageProvider.upload).not.toHaveBeenCalled();
  });

  describe('folder', () => {
    const uploadTo = (query: string) =>
      request(app)
        .post(`/api/v1/uploads/image${query}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .attach('image', jpeg, 'photo.jpg');

    it.each([
      ['', 'products'],
      ['?folder=products', 'products'],
      ['?folder=categories', 'categories'],
    ])('%j stores the image in %s', async (query, folder) => {
      await uploadTo(query).expect(201);
      expect(mockStorageProvider.upload).toHaveBeenCalledWith(expect.anything(), folder);
    });

    it.each(['?folder=anything', '?folder=products/../x', '?folder=products&folder=categories'])(
      '%s is refused (400)',
      async (query) => {
        await uploadTo(query).expect(400);
        expect(mockStorageProvider.upload).not.toHaveBeenCalled();
      },
    );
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
