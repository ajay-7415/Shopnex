import { Request, Response } from 'express';
import { inject, injectable } from 'tsyringe';
import { IJobStore } from '../../application/interfaces/IJobQueue';
import { NotFoundError } from '../../shared/errors';
import { sendSuccess } from '../../shared/utils/apiResponse';

/**
 * Admin view of the background job queue: counts by state, the jobs that
 * gave up, and a way to run a dead job again after fixing its cause.
 */
@injectable()
export class JobController {
  constructor(@inject('IJobStore') private readonly jobs: IJobStore) {}

  getStats = async (_req: Request, res: Response): Promise<void> => {
    sendSuccess(res, await this.jobs.stats(), 'Job queue statistics retrieved');
  };

  listDead = async (req: Request, res: Response): Promise<void> => {
    const limit = Number(req.query.limit ?? 20);
    sendSuccess(res, await this.jobs.listDead(limit), 'Dead jobs retrieved');
  };

  retry = async (req: Request, res: Response): Promise<void> => {
    const job = await this.jobs.retry(String(req.params.id));
    if (!job) throw new NotFoundError('Dead job');
    sendSuccess(res, { id: job.id, type: job.type, status: job.status }, 'Job queued to run again');
  };
}
