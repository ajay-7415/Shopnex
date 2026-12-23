import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { IEmailService } from '../../application/interfaces/IEmailService';
import { ExternalServiceError } from '../../shared/errors';
import { sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class EmailController {
  constructor(
    @inject('IEmailService')
    private readonly emailService: IEmailService,
  ) {}

  sendTestEmail = async (req: Request, res: Response): Promise<void> => {
    const userEmail =
      (req.user as any)?.email || (req.body && req.body.email) || 'admin@shopnex.store';
    const userName = (req.user as any)?.firstName || 'Admin';

    if (!(await this.emailService.sendWelcomeEmail(userEmail, userName))) {
      throw new ExternalServiceError('Email', 'Test notification email could not be sent');
    }

    sendSuccess(
      res,
      { sent: true, recipient: userEmail },
      'Test notification email dispatched successfully',
    );
  };
}
