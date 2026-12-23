import request from 'supertest';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IEmailService } from '../../src/application/interfaces/IEmailService';
import { UserRole } from '../../src/domain/enums/UserRole';
import { env } from '../../src/config/env';

describe('Email Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockEmailService: jest.Mocked<IEmailService>;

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

  beforeAll(() => {
    mockEmailService = {
      sendEmail: jest.fn().mockResolvedValue(true),
      sendWelcomeEmail: jest.fn().mockResolvedValue(true),
      sendOrderConfirmation: jest.fn().mockResolvedValue(true),
      sendOrderStatusUpdate: jest.fn().mockResolvedValue(true),
      sendPasswordReset: jest.fn().mockResolvedValue(true),
      sendEmailVerification: jest.fn().mockResolvedValue(true),
      sendReturnStatusUpdate: jest.fn().mockResolvedValue(true),
    };

    container.registerInstance('IEmailService', mockEmailService);
    app = createApp();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  describe('POST /api/v1/emails/test', () => {
    it('should allow admin to dispatch a test email (200)', async () => {
      const response = await request(app)
        .post('/api/v1/emails/test')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ email: 'admin@shopnex.store' });

      expect(response.status).toBe(200);
      expect(response.body.success).toBe(true);
      expect(response.body.data.sent).toBe(true);
      expect(mockEmailService.sendWelcomeEmail).toHaveBeenCalled();
    });

    it('reports a failed delivery instead of claiming success (502)', async () => {
      mockEmailService.sendWelcomeEmail.mockResolvedValueOnce(false);

      const response = await request(app)
        .post('/api/v1/emails/test')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(response.status).toBe(502);
      expect(response.body.success).toBe(false);
    });

    it('should forbid customer from dispatching test email (403)', async () => {
      const response = await request(app)
        .post('/api/v1/emails/test')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(response.status).toBe(403);
    });

    it('should reject unauthenticated request (401)', async () => {
      const response = await request(app).post('/api/v1/emails/test');

      expect(response.status).toBe(401);
    });
  });
});
