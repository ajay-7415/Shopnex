import { Request, Response } from 'express';
import { injectable, inject } from 'tsyringe';
import { AuthService } from '../../application/services/AuthService';
import { sendCreated, sendSuccess } from '../../shared/utils/apiResponse';
import { AuthenticationError } from '../../shared/errors';

@injectable()
export class AuthController {
  constructor(@inject(AuthService) private readonly authService: AuthService) {}

  register = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.register(req.body);
    sendCreated(res, result, 'User registered successfully');
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const result = await this.authService.login(req.body);
    sendSuccess(res, result, 'Login successful');
  };

  refreshToken = async (req: Request, res: Response): Promise<void> => {
    const tokens = await this.authService.refreshToken(req.body);
    sendSuccess(res, tokens, 'Token refreshed successfully');
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    await this.authService.logout(req.user.id);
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
    const result = await this.authService.verifyEmail(req.body);
    sendSuccess(res, result, 'Email address verified');
  };

  resendEmailVerification = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    await this.authService.resendEmailVerification(req.user.id);
    sendSuccess(res, null, 'A new verification email is on its way');
  };

  changePassword = async (req: Request, res: Response): Promise<void> => {
    if (!req.user) {
      throw new AuthenticationError();
    }
    await this.authService.changePassword(req.user.id, req.body);
    sendSuccess(res, null, 'Password changed successfully');
  };
}
