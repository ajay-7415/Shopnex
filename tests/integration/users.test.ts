import request from 'supertest';
import { createApp } from '../../src/app';
import { container } from '../../src/container';
import { IUserRepository } from '../../src/application/interfaces/IUserRepository';
import { UserRole } from '../../src/domain/enums/UserRole';
import { IUser, IUserAddress } from '../../src/domain/entities/User';
import { env } from '../../src/config/env';
import jwt from 'jsonwebtoken';
import express from 'express';

describe('User Endpoints (Integration Tests)', () => {
  let app: express.Application;
  let mockUserRepo: jest.Mocked<IUserRepository>;

  const mockAddress: IUserAddress = {
    id: '507f1f77bcf86cd799439099',
    street: '123 Market St',
    city: 'San Francisco',
    state: 'CA',
    postalCode: '94105',
    country: 'USA',
    isDefault: true,
  };

  const customerUser: IUser = {
    id: '507f1f77bcf86cd799439011',
    email: 'customer@example.com',
    firstName: 'Jane',
    lastName: 'Smith',
    role: UserRole.CUSTOMER,
    isEmailVerified: true,
    isActive: true,
    addresses: [mockAddress],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const adminUser: IUser = {
    id: '507f1f77bcf86cd799439022',
    email: 'admin@example.com',
    firstName: 'Admin',
    lastName: 'Super',
    role: UserRole.ADMIN,
    isEmailVerified: true,
    isActive: true,
    addresses: [],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  const customerToken = jwt.sign(
    { id: customerUser.id, email: customerUser.email, role: customerUser.role },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  const adminToken = jwt.sign(
    { id: adminUser.id, email: adminUser.email, role: adminUser.role },
    env.JWT_SECRET,
    { expiresIn: '15m' },
  );

  beforeAll(() => {
    mockUserRepo = {
      findById: jest.fn(),
      findByEmail: jest.fn(),
      findByResetToken: jest.fn(),
      findByEmailVerificationToken: jest.fn(),
      findWithPagination: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
      consumeRefreshToken: jest.fn(),
      addAddress: jest.fn(),
      updateAddress: jest.fn(),
      deleteAddress: jest.fn(),
      setDefaultAddress: jest.fn(),
      incrementLoginAttempts: jest.fn(),
      resetLoginAttempts: jest.fn(),
    };

    container.registerInstance('IUserRepository', mockUserRepo);
    container.registerInstance('UserRepository', mockUserRepo);
    app = createApp();
  });

  describe('GET /api/v1/users/me', () => {
    it('should return 401 if unauthenticated', async () => {
      const res = await request(app).get('/api/v1/users/me');
      expect(res.status).toBe(401);
    });

    it('should return current user profile with valid token', async () => {
      mockUserRepo.findById.mockResolvedValue(customerUser);

      const res = await request(app)
        .get('/api/v1/users/me')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.email).toBe(customerUser.email);
    });
  });

  describe('PATCH /api/v1/users/me', () => {
    it('should update current user profile', async () => {
      mockUserRepo.update.mockResolvedValue({ ...customerUser, firstName: 'Janet' });

      const res = await request(app)
        .patch('/api/v1/users/me')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ firstName: 'Janet', role: UserRole.ADMIN });

      expect(mockUserRepo.update).toHaveBeenCalledWith(customerUser.id, { firstName: 'Janet' });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.data.firstName).toBe('Janet');
    });
  });

  describe('DELETE /api/v1/users/me', () => {
    it('should deactivate account', async () => {
      mockUserRepo.update.mockResolvedValue({ ...customerUser, isActive: false });

      const res = await request(app)
        .delete('/api/v1/users/me')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
    });
  });

  describe('Address Book Endpoints', () => {
    it('GET /api/v1/users/me/addresses should list user addresses', async () => {
      mockUserRepo.findById.mockResolvedValue(customerUser);

      const res = await request(app)
        .get('/api/v1/users/me/addresses')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(1);
      expect(res.body.data[0].street).toBe('123 Market St');
    });

    it('POST /api/v1/users/me/addresses should add a new address', async () => {
      mockUserRepo.addAddress.mockResolvedValue([
        mockAddress,
        {
          id: 'addr-2',
          street: '456 Broadway',
          city: 'New York',
          state: 'NY',
          postalCode: '10012',
          country: 'USA',
          isDefault: false,
        },
      ]);

      const res = await request(app)
        .post('/api/v1/users/me/addresses')
        .set('Authorization', `Bearer ${customerToken}`)
        .send({
          street: '456 Broadway',
          city: 'New York',
          state: 'NY',
          postalCode: '10012',
          country: 'USA',
        });

      expect(res.status).toBe(201);
      expect(res.body.data).toHaveLength(2);
    });

    it('PATCH /api/v1/users/me/addresses/:addressId should update an address', async () => {
      mockUserRepo.updateAddress.mockResolvedValue([{ ...mockAddress, city: 'Oakland' }]);

      const res = await request(app)
        .patch(`/api/v1/users/me/addresses/${mockAddress.id}`)
        .set('Authorization', `Bearer ${customerToken}`)
        .send({ city: 'Oakland' });

      expect(res.status).toBe(200);
      expect(res.body.data[0].city).toBe('Oakland');
    });

    it('DELETE /api/v1/users/me/addresses/:addressId should delete an address', async () => {
      mockUserRepo.deleteAddress.mockResolvedValue([]);

      const res = await request(app)
        .delete(`/api/v1/users/me/addresses/${mockAddress.id}`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(0);
    });

    it('POST /api/v1/users/me/addresses/:addressId/default should set default address', async () => {
      mockUserRepo.setDefaultAddress.mockResolvedValue([{ ...mockAddress, isDefault: true }]);

      const res = await request(app)
        .post(`/api/v1/users/me/addresses/${mockAddress.id}/default`)
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data[0].isDefault).toBe(true);
    });
  });

  describe('Admin Endpoints (/api/v1/users)', () => {
    it('should reject non-admin users with 403 Forbidden', async () => {
      const res = await request(app)
        .get('/api/v1/users')
        .set('Authorization', `Bearer ${customerToken}`);

      expect(res.status).toBe(403);
    });

    it('GET /api/v1/users should list users for admin with pagination metadata', async () => {
      mockUserRepo.findWithPagination.mockResolvedValue({
        users: [customerUser, adminUser],
        total: 2,
      });

      const res = await request(app)
        .get('/api/v1/users?page=1&limit=10')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(2);
      expect(res.body.meta.total).toBe(2);
      expect(res.body.meta.page).toBe(1);
    });

    it('sorts users only by fields that the list shows', async () => {
      mockUserRepo.findWithPagination.mockResolvedValue({ users: [], total: 0 });
      const list = (sort: string) =>
        request(app)
          .get('/api/v1/users')
          .query({ sort })
          .set('Authorization', `Bearer ${adminToken}`);

      await list('email').expect(200);
      for (const field of ['password', 'passwordResetToken', '$where', '__proto__']) {
        await list(field).expect(400);
      }
    });

    it('GET /api/v1/users/:id should return user details for admin', async () => {
      mockUserRepo.findById.mockResolvedValue(customerUser);

      const res = await request(app)
        .get(`/api/v1/users/${customerUser.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.data.id).toBe(customerUser.id);
    });

    it('PATCH /api/v1/users/:id/role should update user role', async () => {
      mockUserRepo.findById.mockResolvedValue(customerUser);
      mockUserRepo.update.mockResolvedValue({ ...customerUser, role: UserRole.SELLER });

      const res = await request(app)
        .patch(`/api/v1/users/${customerUser.id}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: UserRole.SELLER });

      expect(res.status).toBe(200);
      expect(res.body.data.role).toBe(UserRole.SELLER);
    });

    it('PATCH /api/v1/users/:id/role should stop an admin becoming super admin', async () => {
      mockUserRepo.findById.mockResolvedValue(adminUser);
      mockUserRepo.update.mockClear();

      const res = await request(app)
        .patch(`/api/v1/users/${adminUser.id}/role`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ role: UserRole.SUPER_ADMIN });

      expect(res.status).toBe(403);
      expect(mockUserRepo.update).not.toHaveBeenCalled();
    });

    it('PATCH /api/v1/users/:id/status should update user status', async () => {
      mockUserRepo.update.mockResolvedValue({ ...customerUser, isActive: false });

      mockUserRepo.findById.mockResolvedValue(customerUser);
      const res = await request(app)
        .patch(`/api/v1/users/${customerUser.id}/status`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ isActive: false });

      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(false);
    });

    it('DELETE /api/v1/users/:id should permanently delete user', async () => {
      mockUserRepo.delete.mockResolvedValue(true);

      mockUserRepo.findById.mockResolvedValue(customerUser);
      const res = await request(app)
        .delete(`/api/v1/users/${customerUser.id}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(204);
    });
  });
});
