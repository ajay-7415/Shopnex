import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { AuditService } from '../../application/services/AuditService';
import { sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class AuditController {
  constructor(@inject(AuditService) private readonly audit: AuditService) {}

  search = async (req: Request, res: Response): Promise<void> => {
    const q = req.query as Record<string, string | undefined>;
    const result = await this.audit.search({
      actorId: q.actorId,
      resourceType: q.resourceType,
      resourceId: q.resourceId,
      action: q.action,
      from: q.from ? new Date(q.from) : undefined,
      to: q.to ? new Date(q.to) : undefined,
      page: q.page ? Number(q.page) : undefined,
      limit: q.limit ? Number(q.limit) : undefined,
    });
    sendSuccess(res, result, 'Audit log retrieved');
  };
}
