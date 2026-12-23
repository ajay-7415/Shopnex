import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { AuthService } from '../../application/services/AuthService';
import { EmailVerificationService } from '../../application/services/EmailVerificationService';
import { SessionService } from '../../application/services/SessionService';
import { SessionContext } from '../../domain/entities/Session';
import { sendCreated, sendSuccess } from '../../shared/utils/apiResponse';
import { AuthenticationError } from '../../shared/errors';

@injectable()
export class AuthController {
  constructor(
    @inject(AuthService) private readonly authService: AuthService,
    @inject(EmailVerificationService)
    private readonly emailVerification: EmailVerificationService,
    @inject(SessionService) private readonly sessions: SessionService,
  ) {}

  private context(req: Request): SessionContext {
    return { userAgent: req.get('user-agent') ?? null, ip: req.ip ?? null };
  }

  register = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.register(req.body, this.context(req));
    sendCreated(res, result, 'User registered successfully');
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.login(req.body, this.context(req));
    sendSuccess(res, result, 'Login successful');
  };

  refreshToken = async (req: Request, res: Response): Promise<void> => {
    const tokens = await this.authService.refreshToken(req.body, this.context(req));
    sendSuccess(res, tokens, 'Token refreshed successfully');
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    await this.authService.logout(req.user.id, req.user.sessionId);
    sendSuccess(res, null, 'Logged out successfully');
  };

  getMe = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    sendSuccess(res, req.user, 'Current user profile');
  };

  forgotPassword = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.forgotPassword(req.body);
    sendSuccess(res, result, result.message);
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    await this.authService.resetPassword(req.body);
    sendSuccess(res, null, 'Password has been reset successfully');
  };

  verifyEmail = async (req: Request, res: Response): Promise<void> => {
    const result = await this.emailVerification.verify(req.body);
    sendSuccess(res, result, 'Email address verified');
  };

  resendEmailVerification = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    await this.emailVerification.resend(req.user.id);
    sendSuccess(res, null, 'A new verification email is on its way');
  };

  changePassword = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    await this.authService.changePassword(req.user.id, req.body, req.user.sessionId);
    sendSuccess(res, null, 'Password changed successfully');
  };

  logoutAll = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    const revoked = await this.authService.logoutAll(req.user.id);
    sendSuccess(res, { revoked }, 'Signed out of all devices');
  };

  listSessions = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    const sessions = await this.sessions.list(req.user.id, req.user.sessionId);
    sendSuccess(res, sessions, 'Active sessions retrieved');
  };

  revokeSession = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    await this.sessions.revokeOwn(req.user.id, String(req.params.id));
    sendSuccess(res, null, 'Device signed out');
  };
}
