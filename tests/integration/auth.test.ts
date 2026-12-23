import request from 'supertest';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IUserRepository } from '../../src/application/interfaces/IUserRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { IUser } from '../../src/domain/entities/User';
import jwt from 'jsonwebtoken';
import express from 'express';
import bcrypt from 'bcryptjs';
import { UserModel } from '../../src/infrastructure/database/models/UserModel';
import { UserRepository } from '../../src/infrastructure/database/repositories/UserRepository';
import { AuthService } from '../../src/application/services/AuthService';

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
      rotateRefreshToken: jest.fn(),
      revokeRefreshTokenFamily: jest.fn(),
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
    container.registerInstance('AccessUserRepository', { findById: async () => mockUser });
    app = createApp();
  });

  it('uses stored credentials for authentication while keeping profile reads public-safe', async () => {
    const password = 'FixturePassword42!';
    const doc = UserModel.hydrate({
      ...mockUser,
      _id: mockUser.id,
      password: await bcrypt.hash(password, 4),
    });
    jest.spyOn(UserModel, 'findOne').mockReturnValue({
      select: async () => doc,
    } as unknown as ReturnType<typeof UserModel.findOne>);
    jest.spyOn(UserModel, 'findById').mockReturnValue({
      select: async () => doc,
      then: (resolve: (value: typeof doc) => unknown) => Promise.resolve(doc).then(resolve),
    } as unknown as ReturnType<typeof UserModel.findById>);
    const users = new UserRepository();
    jest.spyOn(users, 'update').mockImplementation(async (_id, updates) => {
      Object.assign(doc, updates);
      return mockUser;
    });
    jest.spyOn(users, 'rotateRefreshToken').mockImplementation(async (_id, current, next) => {
      expect(doc.refreshToken).toBe(current);
      Object.assign(doc, next);
      return true;
    });
    const auth = new AuthService(
      users,
      { sendPasswordReset: async () => true },
      { welcome: () => {} },
    );

    const { tokens } = await auth.login({ email: mockUser.email, password });
    const renewed = await auth.refreshToken({ refreshToken: tokens.refreshToken });
    expect(renewed.refreshToken).not.toBe(tokens.refreshToken);
    expect(await users.findById(mockUser.id)).not.toHaveProperty('password');
    expect(await users.findById(mockUser.id)).not.toHaveProperty('refreshToken');
    await auth.changePassword(mockUser.id, {
      currentPassword: password,
      newPassword: 'NewFixture123!',
    });
    expect(doc.refreshToken).toBeNull();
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
    it.each([
      ['application/json', 400, 'INVALID_REQUEST_BODY'],
      ['application/json; charset=iso-8859-1', 415, 'UNSUPPORTED_MEDIA_TYPE'],
    ])('should handle invalid request bodies with Content-Type %s', async (type, status, code) => {
      const res = await request(app).post('/api/v1/auth/login').set('Content-Type', type).send('{');

      expect(res.status).toBe(status);
      expect(res.body.success).toBe(false);
      expect(res.body.errors).toEqual([expect.objectContaining({ code })]);
    });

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

  it('uses the current account state when verifying an existing access token', async () => {
    const lookup = container.resolve<{ findById: (id: string) => Promise<unknown> }>(
      'AccessUserRepository',
    );
    const token = jwt.sign(
      { id: mockUser.id, email: mockUser.email, role: UserRole.ADMIN, tokenUse: 'access' },
      process.env.JWT_SECRET!,
      { expiresIn: '5m' },
    );
    const getUsers = () =>
      request(app).get('/api/v1/users').set('Authorization', `Bearer ${token}`);
    const account = jest.spyOn(lookup, 'findById');
    account.mockResolvedValue({ ...mockUser, role: UserRole.CUSTOMER });
    expect((await getUsers()).status).toBe(403);
    account.mockResolvedValue({ ...mockUser, isActive: false });
    expect((await getUsers()).status).toBe(401);
  });

  it('rejects access tokens issued before the last password change', async () => {
    const lookup = container.resolve<{ findById: (id: string) => Promise<unknown> }>(
      'AccessUserRepository',
    );
    const passwordChangedAt = new Date();
    const changedAtSeconds = Math.floor(passwordChangedAt.getTime() / 1000);
    jest.spyOn(lookup, 'findById').mockResolvedValue({ ...mockUser, passwordChangedAt });
    const getMe = (iat: number) =>
      request(app)
        .get('/api/v1/auth/me')
        .set(
          'Authorization',
          `Bearer ${jwt.sign(
            { id: mockUser.id, email: mockUser.email, role: mockUser.role, iat },
            process.env.JWT_SECRET!,
            { expiresIn: '15m' },
          )}`,
        );

    expect((await getMe(changedAtSeconds - 1)).status).toBe(401);
    expect((await getMe(changedAtSeconds)).status).toBe(200);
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
