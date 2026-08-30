import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { ICacheService } from '../../application/interfaces/ICacheService';
import { sendSuccess } from '../../shared/utils/apiResponse';

@injectable()
export class CacheController {
  constructor(
    @inject('ICacheService')
    private readonly cacheService: ICacheService,
  ) {}

  flushCache = async (_req: Request, res: Response): Promise<void> => {
    await this.cacheService.flush();
    sendSuccess(res, { flushed: true }, 'Cache flushed successfully');
  };

  getHealth = async (_req: Request, res: Response): Promise<void> => {
    const health = await this.cacheService.isHealthy();
    sendSuccess(res, health, 'Cache health status retrieved');
  };
}
