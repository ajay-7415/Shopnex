import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { ReturnService } from '../../application/services/ReturnService';
import { UserRole } from '../../domain/enums/UserRole';
import { AuthenticationError } from '../../shared/errors';
import { sendCreated, sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class ReturnController {
  constructor(@inject(ReturnService) private readonly returns: ReturnService) {}

  private user(req: Request) {
    if (!req.user) throw new AuthenticationError();
    return req.user;
  }

  create = async (req: Request, res: Response): Promise<void> => {
    const created = await this.returns.requestReturn(
      this.user(req).id,
      String(req.params.orderId),
      req.body,
    );
    sendCreated(res, created, 'Return requested');
  };

  listMine = async (req: Request, res: Response): Promise<void> => {
    sendSuccess(
      res,
      await this.returns.listForUser(this.user(req).id, req.query),
      'Returns retrieved',
    );
  };

  listAll = async (req: Request, res: Response): Promise<void> => {
    sendSuccess(res, await this.returns.listAll(req.query), 'Returns retrieved');
  };

  getOne = async (req: Request, res: Response): Promise<void> => {
    const user = this.user(req);
    const found = await this.returns.getForUser(
      user.id,
      String(req.params.id),
      user.role === UserRole.ADMIN,
    );
    sendSuccess(res, found, 'Return retrieved');
  };

  cancel = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.returns.cancel(this.user(req).id, String(req.params.id));
    sendSuccess(res, updated, 'Return cancelled');
  };

  approve = async (req: Request, res: Response): Promise<void> => {
    sendSuccess(
      res,
      await this.returns.approve(String(req.params.id), req.body.note),
      'Return approved',
    );
  };

  reject = async (req: Request, res: Response): Promise<void> => {
    sendSuccess(
      res,
      await this.returns.reject(String(req.params.id), req.body.note),
      'Return rejected',
    );
  };

  receive = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.returns.receive(
      String(req.params.id),
      req.body.restock !== false,
      req.body.note,
    );
    sendSuccess(res, updated, 'Return received');
  };

  refund = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.returns.refund(String(req.params.id), req.body.reference);
    sendSuccess(res, updated, 'Return refunded');
  };
}
