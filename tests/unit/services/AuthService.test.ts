import 'reflect-metadata';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AuthService } from '../../../src/application/services/AuthService';
import { IUserRepository } from '../../../src/application/interfaces/IUserRepository';
import { UserRole } from '../../../src/domain/enums/UserRole';
import {
  AuthenticationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../src/shared/errors';
import { IUser } from '../../../src/domain/entities/User';

jest.setTimeout(30000);

describe('AuthService (Unit Tests)', () => {
  let authService: AuthService;
  let passwordReset: jest.Mock;
  let welcome: jest.Mock;
  let verifyEmail: jest.Mock;
  let mockUserRepo: jest.Mocked<IUserRepository>;

  const mockUser: IUser = {
    id: 'user-123',
    email: 'test@example.com',
    password: '$2a$12$e88VwR8zO0xL25uQ89u5.uO1dK8XJ7h4H3i6Q7j9K0L1M2N3O4P5Q', // hashed 'Password123'
    firstName: 'John',
    lastName: 'Doe',
    role: UserRole.CUSTOMER,
    isEmailVerified: false,
    isActive: true,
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
      addAddress: jest.fn(),
      updateAddress: jest.fn(),
      deleteAddress: jest.fn(),
      setDefaultAddress: jest.fn(),
      incrementLoginAttempts: jest.fn(),
      resetLoginAttempts: jest.fn(),
    };

    passwordReset = jest.fn().mockResolvedValue(undefined);
    welcome = jest.fn().mockResolvedValue(undefined);
    verifyEmail = jest.fn().mockResolvedValue(undefined);
    authService = new AuthService(mockUserRepo, { passwordReset, welcome, verifyEmail });
  });

  describe('register', () => {
    it('should successfully register a new user and return tokens', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(null);
      mockUserRepo.create.mockResolvedValue(mockUser);
      mockUserRepo.update.mockResolvedValue(mockUser);

      const result = await authService.register({
        email: 'test@example.com',
        password: 'Password123!',
        firstName: 'John',
        lastName: 'Doe',
      });

      expect(result.user.email).toBe('test@example.com');
      expect(result.tokens.accessToken).toBeDefined();
      expect(result.tokens.refreshToken).toBeDefined();
      expect(mockUserRepo.create).toHaveBeenCalled();
      expect(mockUserRepo.update).toHaveBeenCalled();
    });

    it('stores only a hash of the verification token and emails the plain token', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(null);
      mockUserRepo.create.mockResolvedValue(mockUser);
      mockUserRepo.update.mockResolvedValue(mockUser);

      await authService.register({
        email: 'test@example.com',
        password: 'Password123!',
        firstName: 'John',
        lastName: 'Doe',
      });

      const [userId, plainToken] = verifyEmail.mock.calls[0];
      expect(userId).toBe(mockUser.id);
      expect(plainToken).toMatch(/^[a-f0-9]{64}$/);

      const stored = mockUserRepo.update.mock.calls
        .map(([, data]) => data)
        .find((data) => data.emailVerificationToken)!;
      expect(stored.emailVerificationToken).toBe(
        crypto.createHash('sha256').update(plainToken).digest('hex'),
      );
      expect(stored.emailVerificationExpires!.getTime()).toBeGreaterThan(
        Date.now() + 23 * 60 * 60 * 1000,
      );
      expect(welcome).not.toHaveBeenCalled();
    });

    it('should throw ConflictError if email already exists', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(mockUser);

      await expect(
        authService.register({
          email: 'test@example.com',
          password: 'Password123!',
          firstName: 'John',
          lastName: 'Doe',
        }),
      ).rejects.toThrow(ConflictError);
    });
  });

  describe('login', () => {
    it('should successfully log in with valid credentials', async () => {
      const hashedPassword = await bcrypt.hash('Password123!', 10);
      const activeUser = { ...mockUser, password: hashedPassword };

      mockUserRepo.findByEmail.mockResolvedValue(activeUser);
      mockUserRepo.update.mockResolvedValue(activeUser);

      const result = await authService.login({
        email: 'test@example.com',
        password: 'Password123!',
      });

      expect(result.user.id).toBe('user-123');
      expect(result.tokens.accessToken).toBeDefined();
      expect(result.tokens.refreshToken).toBeDefined();
    });

    it('should throw AuthenticationError if user does not exist', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(null);

      await expect(
        authService.login({
          email: 'nonexistent@example.com',
          password: 'Password123!',
        }),
      ).rejects.toThrow(AuthenticationError);
    });

    it('should increment login attempts and throw on wrong password', async () => {
      const hashedPassword = await bcrypt.hash('CorrectPassword123!', 10);
      mockUserRepo.findByEmail.mockResolvedValue({ ...mockUser, password: hashedPassword });

      await expect(
        authService.login({
          email: 'test@example.com',
          password: 'WrongPassword!',
        }),
      ).rejects.toThrow(AuthenticationError);

      expect(mockUserRepo.incrementLoginAttempts).toHaveBeenCalledWith('user-123');
    });

    it('should reject login if account is currently locked', async () => {
      const lockedUser: IUser = {
        ...mockUser,
        lockUntil: new Date(Date.now() + 10 * 60 * 1000), // 10 mins in future
      };

      mockUserRepo.findByEmail.mockResolvedValue(lockedUser);

      await expect(
        authService.login({
          email: 'test@example.com',
          password: 'Password123!',
        }),
      ).rejects.toThrow(/temporarily locked/i);
    });

    it('should reject login if account is deactivated', async () => {
      const deactivatedUser: IUser = {
        ...mockUser,
        isActive: false,
      };

      mockUserRepo.findByEmail.mockResolvedValue(deactivatedUser);

      await expect(
        authService.login({
          email: 'test@example.com',
          password: 'Password123!',
        }),
      ).rejects.toThrow(/deactivated/i);
    });
  });

  describe('refreshToken', () => {
    it('should rotate and return new tokens with valid refresh token', async () => {
      const validToken = jwt.sign({ id: 'user-123' }, process.env.JWT_SECRET || 'secret', {
        expiresIn: '7d',
      });
      const userWithToken: IUser = { ...mockUser, refreshToken: validToken };

      mockUserRepo.findById.mockResolvedValue(userWithToken);
      mockUserRepo.update.mockResolvedValue(userWithToken);

      const tokens = await authService.refreshToken({ refreshToken: validToken });

      expect(tokens.accessToken).toBeDefined();
      expect(tokens.refreshToken).toBeDefined();
      expect(mockUserRepo.update).toHaveBeenCalled();
    });

    it('should reject if refresh token is mismatched or invalid', async () => {
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, refreshToken: 'other-token' });

      await expect(authService.refreshToken({ refreshToken: 'invalid-token' })).rejects.toThrow(
        AuthenticationError,
      );
    });
  });

  describe('logout', () => {
    it('should clear stored refresh token on logout', async () => {
      await authService.logout('user-123');
      expect(mockUserRepo.update).toHaveBeenCalledWith('user-123', { refreshToken: null });
    });
  });

  describe('forgotPassword & resetPassword', () => {
    it('should generate reset token for existing email', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(mockUser);

      const result = await authService.forgotPassword({ email: 'test@example.com' });
      expect(result).not.toHaveProperty('resetToken');
      expect(passwordReset).toHaveBeenCalledWith(mockUser.email, expect.any(String));
      expect(mockUserRepo.update).toHaveBeenCalled();
    });

    it('should return generic message if email does not exist', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(null);

      const result = await authService.forgotPassword({ email: 'nonexistent@example.com' });
      expect(result.message).toContain('password reset link has been sent');
    });

    it('should reset password with valid token', async () => {
      mockUserRepo.findByResetToken.mockResolvedValue(mockUser);
      mockUserRepo.update.mockResolvedValue(mockUser);

      await expect(
        authService.resetPassword({
          token: 'some-valid-token',
          password: 'NewPassword123!',
        }),
      ).resolves.not.toThrow();

      expect(mockUserRepo.update).toHaveBeenCalledWith(
        mockUser.id,
        expect.objectContaining({ password: 'NewPassword123!', refreshToken: null }),
      );
    });

    it('should reject invalid or expired reset token', async () => {
      mockUserRepo.findByResetToken.mockResolvedValue(null);

      await expect(
        authService.resetPassword({
          token: 'invalid-token',
          password: 'NewPassword123!',
        }),
      ).rejects.toThrow(ValidationError);
    });
  });

  describe('changePassword', () => {
    it('should change password when current password matches', async () => {
      const currentHashed = await bcrypt.hash('OldPassword123!', 1);
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, password: currentHashed });

      await expect(
        authService.changePassword('user-123', {
          currentPassword: 'OldPassword123!',
          newPassword: 'NewPassword123!',
        }),
      ).resolves.not.toThrow();

      expect(mockUserRepo.update).toHaveBeenCalledWith(
        'user-123',
        expect.objectContaining({ password: 'NewPassword123!', refreshToken: null }),
      );
    });

    it('should throw AuthenticationError when current password is wrong', async () => {
      const currentHashed = await bcrypt.hash('CorrectOldPassword123!', 1);
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, password: currentHashed });

      await expect(
        authService.changePassword('user-123', {
          currentPassword: 'WrongPassword!',
          newPassword: 'NewPassword123!',
        }),
      ).rejects.toThrow(AuthenticationError);
    });

    it('should throw NotFoundError if user not found', async () => {
      mockUserRepo.findById.mockResolvedValue(null);

      await expect(
        authService.changePassword('nonexistent-id', {
          currentPassword: 'Password123!',
          newPassword: 'NewPassword123!',
        }),
      ).rejects.toThrow(NotFoundError);
    });
  });

  describe('verifyEmail', () => {
    const token = 'a'.repeat(64);

    it('marks the address verified, clears the token and queues the welcome email', async () => {
      mockUserRepo.findByEmailVerificationToken.mockResolvedValue(mockUser);

      const result = await authService.verifyEmail({ token });

      expect(mockUserRepo.findByEmailVerificationToken).toHaveBeenCalledWith(
        crypto.createHash('sha256').update(token).digest('hex'),
      );
      expect(mockUserRepo.update).toHaveBeenCalledWith(mockUser.id, {
        isEmailVerified: true,
        emailVerificationToken: null,
        emailVerificationExpires: null,
      });
      expect(welcome).toHaveBeenCalledWith(mockUser.id);
      expect(result).toEqual({ email: mockUser.email });
    });

    it('rejects an unknown or expired link', async () => {
      mockUserRepo.findByEmailVerificationToken.mockResolvedValue(null);
      await expect(authService.verifyEmail({ token })).rejects.toThrow(
        'Email verification link is invalid or has expired',
      );
      expect(welcome).not.toHaveBeenCalled();
    });
  });

  describe('resendEmailVerification', () => {
    it('issues a new link for an unverified account', async () => {
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, isEmailVerified: false });
      await authService.resendEmailVerification(mockUser.id);
      expect(verifyEmail).toHaveBeenCalledWith(
        mockUser.id,
        expect.stringMatching(/^[a-f0-9]{64}$/),
      );
    });

    it('refuses when the address is already verified', async () => {
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, isEmailVerified: true });
      await expect(authService.resendEmailVerification(mockUser.id)).rejects.toThrow(
        'Email address is already verified',
      );
      expect(verifyEmail).not.toHaveBeenCalled();
    });

    it('fails for a missing user', async () => {
      mockUserRepo.findById.mockResolvedValue(null);
      await expect(authService.resendEmailVerification('missing')).rejects.toThrow('not found');
    });
  });
});
