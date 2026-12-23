import 'reflect-metadata';
import { UserService } from '../../../src/application/services/UserService';
import { IUserRepository } from '../../../src/application/interfaces/IUserRepository';
import { AuthorizationError, NotFoundError, ValidationError } from '../../../src/shared/errors';
import { UserRole } from '../../../src/domain/enums/UserRole';
import { IUser, IUserAddress } from '../../../src/domain/entities/User';

describe('UserService (Unit Tests)', () => {
  let userService: UserService;
  let mockUserRepo: jest.Mocked<IUserRepository>;
  const endAll = jest.fn();

  const mockAddress: IUserAddress = {
    id: 'addr-1',
    street: '123 Main St',
    city: 'New York',
    state: 'NY',
    postalCode: '10001',
    country: 'USA',
    isDefault: true,
  };

  const mockUser: IUser = {
    id: 'user-123',
    email: 'user@example.com',
    firstName: 'John',
    lastName: 'Doe',
    role: UserRole.CUSTOMER,
    isEmailVerified: true,
    isActive: true,
    addresses: [mockAddress],
    createdAt: new Date(),
    updatedAt: new Date(),
  };

  beforeEach(() => {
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

    userService = new UserService(mockUserRepo, { endAll });
  });

  describe('getProfile', () => {
    it('should return user profile when user exists', async () => {
      mockUserRepo.findById.mockResolvedValue(mockUser);

      const profile = await userService.getProfile('user-123');

      expect(profile.id).toBe('user-123');
      expect(profile.email).toBe('user@example.com');
      expect(mockUserRepo.findById).toHaveBeenCalledWith('user-123');
    });

    it('should throw NotFoundError if user does not exist', async () => {
      mockUserRepo.findById.mockResolvedValue(null);

      await expect(userService.getProfile('non-existent')).rejects.toThrow(NotFoundError);
    });
  });

  describe('updateProfile', () => {
    it('should update and return updated user', async () => {
      const updatedUser = { ...mockUser, firstName: 'Jane' };
      mockUserRepo.update.mockResolvedValue(updatedUser);

      const result = await userService.updateProfile('user-123', { firstName: 'Jane' });

      expect(result.firstName).toBe('Jane');
      expect(mockUserRepo.update).toHaveBeenCalledWith('user-123', { firstName: 'Jane' });
    });

    it('should throw NotFoundError if user to update does not exist', async () => {
      mockUserRepo.update.mockResolvedValue(null);

      await expect(
        userService.updateProfile('non-existent', { firstName: 'Jane' }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('deactivateAccount', () => {
    it('should deactivate user account and clear refresh token', async () => {
      mockUserRepo.update.mockResolvedValue({ ...mockUser, isActive: false });

      await userService.deactivateAccount('user-123');

      expect(mockUserRepo.update).toHaveBeenCalledWith('user-123', {
        isActive: false,
        refreshToken: null,
      });
      expect(endAll).toHaveBeenCalledWith('user-123', 'account_deactivated');
    });

    it('should throw NotFoundError if user does not exist', async () => {
      mockUserRepo.update.mockResolvedValue(null);

      await expect(userService.deactivateAccount('non-existent')).rejects.toThrow(NotFoundError);
    });
  });

  describe('Address Book', () => {
    it('should return addresses for a user', async () => {
      mockUserRepo.findById.mockResolvedValue(mockUser);

      const addresses = await userService.getAddresses('user-123');

      expect(addresses).toHaveLength(1);
      expect(addresses[0].street).toBe('123 Main St');
    });

    it('limits how many addresses one customer can save', async () => {
      const address = { street: 'S', city: 'C', state: 'S', postalCode: '1', country: 'US' };
      const withAddresses = (count: number) => ({
        ...mockUser,
        addresses: Array.from({ length: count }, () => mockAddress),
      });
      mockUserRepo.addAddress.mockResolvedValue([mockAddress]);

      mockUserRepo.findById.mockResolvedValue(withAddresses(19));
      await userService.addAddress('user-123', address);
      mockUserRepo.findById.mockResolvedValue(withAddresses(20));
      await expect(userService.addAddress('user-123', address)).rejects.toThrow(ValidationError);
      expect(mockUserRepo.addAddress).toHaveBeenCalledTimes(1);
    });

    it('should add a new address', async () => {
      mockUserRepo.findById.mockResolvedValue(mockUser);
      const newAddress = {
        street: '456 Oak St',
        city: 'Boston',
        state: 'MA',
        postalCode: '02101',
        country: 'USA',
      };
      mockUserRepo.addAddress.mockResolvedValue([
        mockAddress,
        { id: 'addr-2', ...newAddress, isDefault: false },
      ]);

      const addresses = await userService.addAddress('user-123', newAddress);

      expect(addresses).toHaveLength(2);
      expect(mockUserRepo.addAddress).toHaveBeenCalledWith('user-123', newAddress);
    });

    it('should update an existing address', async () => {
      const updatedList = [{ ...mockAddress, street: '789 Pine St' }];
      mockUserRepo.updateAddress.mockResolvedValue(updatedList);

      const result = await userService.updateAddress('user-123', 'addr-1', {
        street: '789 Pine St',
      });

      expect(result[0].street).toBe('789 Pine St');
      expect(mockUserRepo.updateAddress).toHaveBeenCalledWith('user-123', 'addr-1', {
        street: '789 Pine St',
      });
    });

    it('should delete an address', async () => {
      mockUserRepo.deleteAddress.mockResolvedValue([]);

      const result = await userService.deleteAddress('user-123', 'addr-1');

      expect(result).toHaveLength(0);
      expect(mockUserRepo.deleteAddress).toHaveBeenCalledWith('user-123', 'addr-1');
    });

    it('should set an address as default', async () => {
      mockUserRepo.setDefaultAddress.mockResolvedValue([mockAddress]);

      const result = await userService.setDefaultAddress('user-123', 'addr-1');

      expect(result[0].isDefault).toBe(true);
      expect(mockUserRepo.setDefaultAddress).toHaveBeenCalledWith('user-123', 'addr-1');
    });
  });

  describe('Admin Operations', () => {
    it('should list users with pagination metadata', async () => {
      mockUserRepo.findWithPagination.mockResolvedValue({
        users: [mockUser],
        total: 1,
      });

      const result = await userService.listUsers({ page: 1, limit: 10, role: UserRole.CUSTOMER });

      expect(result.users).toHaveLength(1);
      expect(result.meta.total).toBe(1);
      expect(result.meta.page).toBe(1);
      expect(mockUserRepo.findWithPagination).toHaveBeenCalled();
    });

    it('should get user by id for admin', async () => {
      mockUserRepo.findById.mockResolvedValue(mockUser);

      const user = await userService.getUserById('user-123');

      expect(user.id).toBe('user-123');
    });

    it('should update user role', async () => {
      const adminUser = { ...mockUser, role: UserRole.ADMIN };
      mockUserRepo.update.mockResolvedValue(adminUser);

      const result = await userService.updateUserRole(
        'user-123',
        { role: UserRole.ADMIN },
        UserRole.SUPER_ADMIN,
      );

      expect(result.role).toBe(UserRole.ADMIN);
      expect(mockUserRepo.update).toHaveBeenCalledWith('user-123', { role: UserRole.ADMIN });
    });

    it('should update user status', async () => {
      const deactivatedUser = { ...mockUser, isActive: false };
      mockUserRepo.update.mockResolvedValue(deactivatedUser);

      const result = await userService.updateUserStatus(
        'user-123',
        { isActive: false },
        UserRole.SUPER_ADMIN,
      );

      expect(result.isActive).toBe(false);
      expect(mockUserRepo.update).toHaveBeenCalledWith('user-123', {
        isActive: false,
        refreshToken: null,
      });
      expect(endAll).toHaveBeenCalledWith('user-123', 'account_deactivated');
    });

    it('should delete a user permanently', async () => {
      mockUserRepo.delete.mockResolvedValue(true);

      await userService.deleteUser('user-123', UserRole.SUPER_ADMIN);

      expect(mockUserRepo.delete).toHaveBeenCalledWith('user-123');
    });

    it('should throw NotFoundError when deleting non-existent user', async () => {
      mockUserRepo.delete.mockResolvedValue(false);

      await expect(userService.deleteUser('non-existent', UserRole.SUPER_ADMIN)).rejects.toThrow(
        NotFoundError,
      );
    });

    it('lets admins manage accounts below super admin', async () => {
      mockUserRepo.findById.mockResolvedValue(mockUser);
      mockUserRepo.update.mockResolvedValue({ ...mockUser, role: UserRole.ADMIN });

      await expect(
        userService.updateUserRole('user-123', { role: UserRole.ADMIN }, UserRole.ADMIN),
      ).resolves.toMatchObject({ role: UserRole.ADMIN });
    });

    it('stops admins from granting the super admin role', async () => {
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, role: UserRole.ADMIN });

      await expect(
        userService.updateUserRole('user-123', { role: UserRole.SUPER_ADMIN }, UserRole.ADMIN),
      ).rejects.toThrow(AuthorizationError);
      expect(mockUserRepo.update).not.toHaveBeenCalled();
    });

    it('stops admins from demoting, disabling, or deleting a super admin', async () => {
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, role: UserRole.SUPER_ADMIN });

      await expect(
        userService.updateUserRole('user-123', { role: UserRole.CUSTOMER }, UserRole.ADMIN),
      ).rejects.toThrow(AuthorizationError);
      await expect(
        userService.updateUserStatus('user-123', { isActive: false }, UserRole.ADMIN),
      ).rejects.toThrow(AuthorizationError);
      await expect(userService.deleteUser('user-123', UserRole.ADMIN)).rejects.toThrow(
        AuthorizationError,
      );
      expect(mockUserRepo.update).not.toHaveBeenCalled();
      expect(mockUserRepo.delete).not.toHaveBeenCalled();
    });
  });
});
