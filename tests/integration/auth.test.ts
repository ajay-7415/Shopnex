import request from 'supertest';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IUserRepository } from '../../src/application/interfaces/IUserRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { IUser } from '../../src/domain/entities/User';
import jwt from 'jsonwebtoken';
import express from 'express';

describe('Auth Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockUserRepo: jest.Mocked<IUserRepository>;

  const mockUser: IUser = {
    id: '507f1f77bcf86cd799439011',
    email: 'buyer@example.com',
    password: '$2a$10$hashedpasswordplaceholder1234567890',
    firstName: 'Jane',
    lastName: 'Smith',
    role: UserRole.CUSTOMER,
    isEmailVerified: false,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeAll(() => {
    mockUserRepo = {
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findByResetToken: jest.fn(),
      findWithPagination: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      addAddress: jest.fn(),
      updateAddress: jest.fn(),
      deleteAddress: jest.fn(),
      setDefaultAddress: jest.fn(),
      incrementLoginAttempts: jest.fn(),
      resetLoginAttempts: jest.fn(),
    };

    container.registerInstance('UserRepository', mockUserRepo);
    app = createApp();
  });

  describe('POST /api/v1/auth/register', () => {
    it('should register a new user successfully with 201 Created', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(null);
      mockUserRepo.create.mockResolvedValue(mockUser);
      mockUserRepo.update.mockResolvedValue(mockUser);

      const res = await request(app).post('/api/v1/auth/register').send({
        role: UserRole.ADMIN,
        email: 'buyer@example.com',
        password: 'Password123!',
        firstName: 'Jane',
        lastName: 'Smith',
      });

      expect(res.status).toBe(201);
      expect(mockUserRepo.create).toHaveBeenCalledWith(
        expect.objectContaining({ role: UserRole.CUSTOMER }),
      );
      expect(res.body.success).toBe(true);
      expect(res.body.data.user.email).toBe('buyer@example.com');
      expect(res.body.data.tokens.accessToken).toBeDefined();
      expect(res.body.data.tokens.refreshToken).toBeDefined();
    });

    it('should return 400 when required fields are missing', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'invalid-email',
        // missing password and names
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.errors.length).toBeGreaterThan(0);
    });

    it('should return 400 when password is weak', async () => {
      const res = await request(app).post('/api/v1/auth/register').send({
        email: 'buyer2@example.com',
        password: 'weak',
        firstName: 'Jane',
        lastName: 'Smith',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toBe('Validation failed');
    });
  });

  describe('POST /api/v1/auth/login', () => {
    it('should return 400 when email or password format is invalid', async () => {
      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'not-an-email',
        password: '',
      });

      expect(res.status).toBe(400);
      expect(res.body.success).toBe(false);
    });

    it('should return 401 when credentials are incorrect', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(null);

      const res = await request(app).post('/api/v1/auth/login').send({
        email: 'nonexistent@example.com',
        password: 'Password123!',
      });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
      expect(res.body.errors[0].code).toBe('AUTHENTICATION_ERROR');
    });
  });

  describe('GET /api/v1/auth/me', () => {
    it('should reject unauthenticated request with 401', async () => {
      const res = await request(app).get('/api/v1/auth/me');

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('should return user profile with valid Bearer token', async () => {
      const token = jwt.sign(
        { id: mockUser.id, email: mockUser.email, role: mockUser.role },
        process.env.JWT_SECRET || 'test-secret',
        { expiresIn: '15m' },
      );

      const res = await request(app).get('/api/v1/auth/me').set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(mockUser.email);
    });
  });

  describe('POST /api/v1/auth/logout', () => {
    it('should logout user and return 200', async () => {
      const token = jwt.sign(
        { id: mockUser.id, email: mockUser.email, role: mockUser.role },
        process.env.JWT_SECRET || 'test-secret',
        { expiresIn: '15m' },
      );

      mockUserRepo.update.mockResolvedValue(mockUser);

      const res = await request(app)
        .post('/api/v1/auth/logout')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });
});
