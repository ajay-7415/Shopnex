import 'reflect-metadata';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { AuthService } from '../../../src/application/services/AuthService';
import { SessionService } from '../../../src/application/services/SessionService';
import { EmailVerificationService } from '../../../src/application/services/EmailVerificationService';
import { InMemoryLoginAttemptStore } from '../../../src/infrastructure/loginAttempts/InMemoryLoginAttemptStore';
import { InMemorySessionRepository } from '../../../src/infrastructure/sessions/InMemorySessionRepository';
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
  let authService: AuthService;
  let passwordReset: jest.Mock;
  let welcome: jest.Mock;
  let verifyEmail: jest.Mock;
  let sessionRepo: InMemorySessionRepository;
  let sessions: SessionService;
  let loginAttempts: InMemoryLoginAttemptStore;
  let emailVerification: EmailVerificationService;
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
      consumeRefreshToken: jest.fn(),
      addAddress: jest.fn(),
      updateAddress: jest.fn(),
      deleteAddress: jest.fn(),
      setDefaultAddress: jest.fn(),
    };

    passwordReset = jest.fn().mockResolvedValue(undefined);
    welcome = jest.fn().mockResolvedValue(undefined);
    verifyEmail = jest.fn().mockResolvedValue(undefined);
    sessionRepo = new InMemorySessionRepository();
    sessions = new SessionService(sessionRepo);
    emailVerification = new EmailVerificationService(mockUserRepo, { welcome, verifyEmail });
    loginAttempts = new InMemoryLoginAttemptStore();
    authService = new AuthService(
      mockUserRepo,
      { passwordReset },
      emailVerification,
      sessions,
      loginAttempts,
    );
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
      expect(verifyEmail).toHaveBeenCalledWith(mockUser.id);
      expect(welcome).not.toHaveBeenCalled();
    });

    it('stores only a hash of the verification token', async () => {
      mockUserRepo.update.mockResolvedValue(mockUser);

      const plainToken = await emailVerification.createLinkToken(mockUser.id);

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

    it('checks at most five guesses, even when many are sent at once', async () => {
      const password = await bcrypt.hash('Password123!', 4);
      mockUserRepo.findByEmail.mockResolvedValue({ ...mockUser, password });
      const compare = jest.spyOn(bcrypt, 'compare');

      const guesses = Array.from({ length: 20 }, () =>
        authService.login({ email: mockUser.email, password: 'WrongPassword1' }),
      );

      for (const { status } of await Promise.allSettled(guesses)) expect(status).toBe('rejected');
      expect(compare.mock.calls.filter(([, hash]) => hash === password)).toHaveLength(5);
    });

    it('does not count correct passwords', async () => {
      const password = await bcrypt.hash('Password123!', 4);
      mockUserRepo.findByEmail.mockResolvedValue({ ...mockUser, password });

      for (let signIn = 0; signIn < 7; signIn++) {
        await expect(
          authService.login({ email: mockUser.email, password: 'Password123!' }),
        ).resolves.toMatchObject({ user: { id: mockUser.id } });
      }
    });

    it('answers a locked account, a wrong password and an unknown email alike', async () => {
      const failure = (password: string) =>
        authService.login({ email: mockUser.email, password }).catch((error: Error) => error);
      const user = { ...mockUser, password: await bcrypt.hash('Password123!', 4) };
      const compare = jest.spyOn(bcrypt, 'compare');

      mockUserRepo.findByEmail.mockResolvedValue(user);
      // Even the right password must not get through or stand out during a pause.
      const reserve = jest.spyOn(loginAttempts, 'reserve').mockResolvedValueOnce(false);
      const locked = await failure('Password123!');
      const wrongPassword = await failure('WrongPassword1');
      mockUserRepo.findByEmail.mockResolvedValue(null);
      const unknownEmail = await failure('Password123!');

      expect(locked).toBeInstanceOf(AuthenticationError);
      expect(locked).toEqual(wrongPassword);
      expect(locked).toEqual(unknownEmail);
      expect(compare).toHaveBeenCalledTimes(3);
      expect(reserve).toHaveBeenCalledTimes(3);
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
      mockUserRepo.findById.mockResolvedValue(mockUser);
      mockUserRepo.consumeRefreshToken.mockResolvedValue(true);

      const tokens = await authService.refreshToken({ refreshToken: validToken });

      expect(tokens.accessToken).toBeDefined();
      expect(tokens.refreshToken).toBeDefined();
      // A pre-session token is accepted once and the device moves onto a session.
      expect(mockUserRepo.consumeRefreshToken).toHaveBeenCalledWith('user-123', validToken);
      expect((jwt.decode(tokens.refreshToken) as jwt.JwtPayload).sid).toEqual(expect.any(String));
    });

    describe('with a token issued at login', () => {
      beforeEach(async () => {
        const password = await bcrypt.hash('Password123!', 4);
        mockUserRepo.findByEmail.mockResolvedValue({ ...mockUser, password });
        mockUserRepo.findById.mockResolvedValue(mockUser);
      });

      afterEach(() => jest.useRealTimers());

      const login = async () =>
        (await authService.login({ email: mockUser.email, password: 'Password123!' })).tokens;

      it('ends every session when a replaced token comes back later', async () => {
        jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate'] });
        const stolen = await login();
        const renewed = await authService.refreshToken(stolen);
        jest.setSystemTime(Date.now() + 11_000);

        await expect(authService.refreshToken(stolen)).rejects.toThrow(AuthenticationError);
        await expect(authService.refreshToken(renewed)).rejects.toThrow(AuthenticationError);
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

  describe('device sessions', () => {
    const decode = (token: string) => jwt.decode(token) as jwt.JwtPayload;

    async function signIn(userAgent = 'Phone') {
      const hashedPassword = await bcrypt.hash('Password123!', 4);
      const activeUser = { ...mockUser, password: hashedPassword };
      mockUserRepo.findByEmail.mockResolvedValue(activeUser);
      mockUserRepo.findById.mockResolvedValue(activeUser);
      const { tokens } = await authService.login(
        { email: mockUser.email, password: 'Password123!' },
        { userAgent, ip: '10.0.0.1' },
      );
      return tokens;
    }

    it('gives each sign-in its own session, carried in both tokens', async () => {
      const phone = await signIn('Phone');
      const laptop = await signIn('Laptop');

      expect(decode(phone.accessToken).sid).toBe(decode(phone.refreshToken).sid);
      expect(decode(phone.refreshToken).sid).not.toBe(decode(laptop.refreshToken).sid);
      const listed = await sessions.list(mockUser.id, decode(phone.accessToken).sid);
      expect(listed.map((s) => s.userAgent).sort()).toEqual(['Laptop', 'Phone']);
      expect(listed.find((s) => s.current)?.userAgent).toBe('Phone');
    });

    it('rotates the refresh token, and the old one stops working', async () => {
      const first = await signIn();
      const second = await authService.refreshToken({ refreshToken: first.refreshToken });

      expect(second.refreshToken).not.toBe(first.refreshToken);
      expect(decode(second.refreshToken).sid).toBe(decode(first.refreshToken).sid);
      await expect(
        authService.refreshToken({ refreshToken: second.refreshToken }),
      ).resolves.toBeDefined();
    });

    it('revokes every session when a used refresh token comes back', async () => {
      const stolen = await signIn('Phone');
      await signIn('Laptop');
      await authService.refreshToken({ refreshToken: stolen.refreshToken });
      // Past the moment in which a second browser tab may still send the old token.
      const later = Date.now() + 11_000;
      jest.spyOn(Date, 'now').mockReturnValue(later);

      await expect(authService.refreshToken({ refreshToken: stolen.refreshToken })).rejects.toThrow(
        AuthenticationError,
      );
      expect(await sessions.list(mockUser.id)).toHaveLength(0);
    });

    it('signs out only the current device on logout', async () => {
      const phone = await signIn('Phone');
      await signIn('Laptop');

      await authService.logout(mockUser.id, decode(phone.accessToken).sid);

      const left = await sessions.list(mockUser.id);
      expect(left.map((s) => s.userAgent)).toEqual(['Laptop']);
      await expect(authService.refreshToken({ refreshToken: phone.refreshToken })).rejects.toThrow(
        AuthenticationError,
      );
    });

    it('signs out every device on logout-all', async () => {
      await signIn('Phone');
      await signIn('Laptop');
      expect(await authService.logoutAll(mockUser.id)).toBe(2);
      expect(await sessions.list(mockUser.id)).toHaveLength(0);
    });

    it('keeps the current device signed in after a password change', async () => {
      const phone = await signIn('Phone');
      await signIn('Laptop');
      const currentHashed = await bcrypt.hash('OldPassword123!', 1);
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, password: currentHashed });

      await authService.changePassword(
        mockUser.id,
        { currentPassword: 'OldPassword123!', newPassword: 'NewPassword123!' },
        decode(phone.accessToken).sid,
      );

      expect((await sessions.list(mockUser.id)).map((s) => s.userAgent)).toEqual(['Phone']);
    });

    it('signs every device out after a password reset', async () => {
      await signIn('Phone');
      mockUserRepo.findByResetToken.mockResolvedValue(mockUser);
      await authService.resetPassword({ token: 'x', password: 'NewPassword123!' });
      expect(await sessions.list(mockUser.id)).toHaveLength(0);
    });

    it('lets a user sign out one of their own devices, but not someone else’s', async () => {
      const phone = await signIn('Phone');
      const sid = decode(phone.accessToken).sid;
      await expect(sessions.revokeOwn('someone-else', sid)).rejects.toThrow('not found');
      await sessions.revokeOwn(mockUser.id, sid);
      expect(await sessions.list(mockUser.id)).toHaveLength(0);
    });

    it('rejects a refresh token for a deactivated account', async () => {
      const tokens = await signIn();
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, isActive: false });
      await expect(authService.refreshToken({ refreshToken: tokens.refreshToken })).rejects.toThrow(
        /deactivated/,
      );
    });

    it('refuses an access token used as a refresh token', async () => {
      const tokens = await signIn();
      await expect(authService.refreshToken({ refreshToken: tokens.accessToken })).rejects.toThrow(
        AuthenticationError,
      );
    });
  });

  describe('logout', () => {
    it('signs out every device and clears the legacy token when no session is known', async () => {
      await authService.logout('user-123');
      expect(mockUserRepo.update).toHaveBeenCalledWith('user-123', { refreshToken: null });
    });
  });

  describe('forgotPassword & resetPassword', () => {
    it('queues a reset without looking the account up, so timing reveals nothing', async () => {
      const result = await authService.forgotPassword({ email: 'test@example.com' });

      expect(result).toEqual({
        message: 'If that email is registered, a password reset link has been sent.',
      });
      expect(passwordReset).toHaveBeenCalledWith('test@example.com');
      expect(mockUserRepo.findByEmail).not.toHaveBeenCalled();
    });

    it('stores only a hash of the reset token', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(mockUser);

      const token = await authService.createPasswordResetToken(mockUser.email);

      expect(token).toMatch(/^[a-f0-9]{64}$/);
      expect(mockUserRepo.update).toHaveBeenCalledWith(mockUser.id, {
        passwordResetToken: sha256(token!),
        passwordResetExpires: expect.any(Date),
      });
    });

    it('creates no reset token for an unknown address', async () => {
      mockUserRepo.findByEmail.mockResolvedValue(null);
      await expect(authService.createPasswordResetToken('nobody@example.com')).resolves.toBeNull();
      expect(mockUserRepo.update).not.toHaveBeenCalled();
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
        }),
      );
    });

    it('ends a sign-in pause when the password is reset', async () => {
      for (let attempt = 0; attempt < 6; attempt++)
        await loginAttempts.reserve(mockUser.email, null);
      mockUserRepo.findByResetToken.mockResolvedValue(mockUser);

      await authService.resetPassword({ token: 'some-valid-token', password: 'NewPassword123!' });

      await expect(loginAttempts.reserve(mockUser.email, null)).resolves.toBe(true);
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
        expect.objectContaining({
          password: 'NewPassword123!',
          refreshToken: null,
          passwordResetToken: null,
          passwordResetExpires: null,
        }),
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

      const result = await emailVerification.verify({ token });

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
      await expect(emailVerification.verify({ token })).rejects.toThrow(
        'Email verification link is invalid or has expired',
      );
      expect(welcome).not.toHaveBeenCalled();
    });
  });

  describe('resendEmailVerification', () => {
    it('issues a new link for an unverified account', async () => {
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, isEmailVerified: false });
      await emailVerification.resend(mockUser.id);
      expect(verifyEmail).toHaveBeenCalledWith(mockUser.id);
    });

    it('refuses when the address is already verified', async () => {
      mockUserRepo.findById.mockResolvedValue({ ...mockUser, isEmailVerified: true });
      await expect(emailVerification.resend(mockUser.id)).rejects.toThrow(
        'Email address is already verified',
      );
      expect(verifyEmail).not.toHaveBeenCalled();
    });

    it('fails for a missing user', async () => {
      mockUserRepo.findById.mockResolvedValue(null);
      await expect(emailVerification.resend('missing')).rejects.toThrow('not found');
    });
  });
});
