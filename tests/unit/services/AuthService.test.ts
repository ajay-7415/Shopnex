import 'reflect-metadata';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AuthService } from '../../../src/application/services/AuthService';
import { IUserRepository } from '../../../src/application/interfaces/IUserRepository';
import { CONSTANTS } from '../../../src/config/constants';
import { UserRole } from '../../../src/domain/enums/UserRole';
import {
  AuthenticationError,
  ConflictError,
  NotFoundError,
  ValidationError,
} from '../../../src/shared/errors';
import { IUser } from '../../../src/domain/entities/User';

jest.setTimeout(30000);

const sha256 = (value: string) => crypto.createHash('sha256').update(value).digest('hex');

describe('AuthService (Unit Tests)', () => {
  const welcome = jest.fn();
  let authService: AuthService;
  let sendPasswordReset: jest.Mock;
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

    sendPasswordReset = jest.fn().mockResolvedValue(true);
    authService = new AuthService(mockUserRepo, { sendPasswordReset }, { welcome });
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
      expect(welcome).toHaveBeenCalledWith(mockUser);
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
        password: await bcrypt.hash('Password123!', 4),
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

    it('does not reveal that an account is deactivated without the password', async () => {
      const password = await bcrypt.hash('Password123!', 4);
      mockUserRepo.findByEmail.mockResolvedValue({ ...mockUser, password, isActive: false });

      await expect(
        authService.login({ email: mockUser.email, password: 'WrongPassword1' }),
      ).rejects.toThrow('Invalid email or password');
    });

    it('spends the cost of a password check on unknown emails', async () => {
      const compare = jest.spyOn(bcrypt, 'compare');
      mockUserRepo.findByEmail.mockResolvedValue(null);

      await expect(
        authService.login({ email: 'nobody@example.com', password: 'Password123!' }),
      ).rejects.toThrow('Invalid email or password');
      expect(compare).toHaveBeenCalledTimes(1);
      expect(bcrypt.getRounds(compare.mock.calls[0][1])).toBe(CONSTANTS.PASSWORD.SALT_ROUNDS);
    });
  });

  describe('refreshToken', () => {
    it('should rotate and return new tokens with valid refresh token', async () => {
      const validToken = jwt.sign({ id: 'user-123' }, process.env.JWT_SECRET || 'secret', {
        expiresIn: '7d',
      });
      const userWithToken: IUser = { ...mockUser, refreshToken: validToken };

      mockUserRepo.findById.mockResolvedValue(userWithToken);
      mockUserRepo.rotateRefreshToken.mockResolvedValue(true);

      const tokens = await authService.refreshToken({ refreshToken: validToken });

      expect(tokens.accessToken).toBeDefined();
      expect(tokens.refreshToken).toBeDefined();
      expect(mockUserRepo.rotateRefreshToken).toHaveBeenCalledWith(
        'user-123',
        validToken,
        expect.objectContaining({ refreshToken: sha256(tokens.refreshToken) }),
      );
    });

    describe('with a token issued at login', () => {
      const session: Partial<IUser> = {};

      beforeEach(async () => {
        const password = await bcrypt.hash('Password123!', 4);
        mockUserRepo.findByEmail.mockResolvedValue({ ...mockUser, password });
        mockUserRepo.update.mockImplementation(async (_id, data) => {
          Object.assign(session, data);
          return mockUser;
        });
        mockUserRepo.findById.mockImplementation(async () => ({ ...mockUser, ...session }));
        mockUserRepo.rotateRefreshToken.mockImplementation(async (_id, current, next) => {
          if (session.refreshToken !== current) return false;
          Object.assign(session, next);
          return true;
        });
        mockUserRepo.revokeRefreshTokenFamily.mockImplementation(async (_id, family) => {
          if (session.refreshTokenFamily === family) {
            Object.assign(session, { refreshToken: null, refreshTokenFamily: null });
          }
        });
      });

      const login = async () =>
        (await authService.login({ email: mockUser.email, password: 'Password123!' })).tokens;

      it('stores a hash instead of the refresh token', async () => {
        const { refreshToken } = await login();
        expect(session.refreshToken).toBe(sha256(refreshToken));
      });

      it('revokes the session when a rotated token is presented again', async () => {
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
        const stolen = await login();
        const renewed = await authService.refreshToken(stolen);
        jest.setSystemTime(Date.now() + 11_000);

        await expect(authService.refreshToken(stolen)).rejects.toThrow(AuthenticationError);
        await expect(authService.refreshToken(renewed)).rejects.toThrow(AuthenticationError);
        expect(session.refreshToken).toBeNull();
        jest.useRealTimers();
      });

      it('lets only one of two concurrent refreshes succeed', async () => {
        const tokens = await login();
        const results = await Promise.allSettled([
          authService.refreshToken(tokens),
          authService.refreshToken(tokens),
        ]);
        const renewed = results.flatMap((result) =>
          result.status === 'fulfilled' ? [result.value] : [],
        );
        expect(renewed).toHaveLength(1);

        // The slower request came from the same user, so the session goes on.
        await expect(authService.refreshToken(renewed[0])).resolves.toHaveProperty('accessToken');
      });

      it('keeps the session when a second tab refreshes just after the first', async () => {
        const tokens = await login();
        const renewed = await authService.refreshToken(tokens);

        await expect(authService.refreshToken(tokens)).rejects.toThrow(AuthenticationError);
        await expect(authService.refreshToken(renewed)).resolves.toHaveProperty('accessToken');
      });

      it('allows no grace for a token replaced more than once', async () => {
        const first = await login();
        const second = await authService.refreshToken(first);
        const third = await authService.refreshToken(second);

        await expect(authService.refreshToken(first)).rejects.toThrow(AuthenticationError);
        await expect(authService.refreshToken(third)).rejects.toThrow(AuthenticationError);
      });

      it('keeps the newer login when a token from an older login is presented', async () => {
        const older = await login();
        const newer = await login();

        await expect(authService.refreshToken(older)).rejects.toThrow(AuthenticationError);
        await expect(authService.refreshToken(newer)).resolves.toHaveProperty('accessToken');
      });
    });

    it('reports a database failure instead of signing the user out', async () => {
      const token = jwt.sign({ id: 'user-123', tokenUse: 'refresh' }, process.env.JWT_SECRET!);
      mockUserRepo.findById.mockRejectedValue(new Error('connection reset'));

      await expect(authService.refreshToken({ refreshToken: token })).rejects.toThrow(
        'connection reset',
      );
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
      expect(sendPasswordReset).toHaveBeenCalledWith(mockUser.email, expect.any(String));
      expect(mockUserRepo.update).toHaveBeenCalled();
    });

    it('answers without waiting for the email to be delivered', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(mockUser);
      sendPasswordReset.mockReturnValue(new Promise(() => {}));

      const result = await authService.forgotPassword({ email: mockUser.email });
      expect(result.message).toContain('password reset link has been sent');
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
        expect.objectContaining({
          password: 'NewPassword123!',
          refreshToken: null,
          loginAttempts: 0,
          lockUntil: null,
        }),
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
});
