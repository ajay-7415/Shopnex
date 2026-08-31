import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { container } from '../../container';
import { ICacheService } from '../../application/interfaces/ICacheService';

const healthRouter = Router();

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Liveness check
 *     description: Returns 200 if the server process is alive and responding
 *     tags:
 *       - System Health
 *     responses:
 *       200:
 *         description: Server process is healthy
 */
healthRouter.get('/health', (_req: Request, res: Response) => {
  res.status(200).json({
    success: true,
    data: {
      status: 'healthy',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
    },
    message: 'Server is healthy',
    errors: [],
  });
});

/**
 * @swagger
 * /ready:
 *   get:
 *     summary: Readiness probe with diagnostics
 *     description: Returns 200 with database, cache, and system memory diagnostics when ready
 *     tags:
 *       - System Health
 *     responses:
 *       200:
 *         description: Server is ready to process incoming traffic
 *       503:
 *         description: Server dependencies unavailable
 */
healthRouter.get('/ready', async (_req: Request, res: Response) => {
  let cacheStatus: 'healthy' | 'degraded' | 'disconnected' = 'disconnected';
  try {
    const cacheService = container.resolve<ICacheService>('ICacheService');
    const health = await cacheService.isHealthy();
    cacheStatus = health.status;
  } catch {
    cacheStatus = 'disconnected';
  }

  const dbState = mongoose.connection.readyState;
  const dbStatus = dbState === 1 ? 'connected' : dbState === 2 ? 'connecting' : 'disconnected';
  const isReady = dbState === 1 || process.env.NODE_ENV === 'test';

  const memory = process.memoryUsage();

  res.status(isReady ? 200 : 503).json({
    success: isReady,
    data: {
      status: isReady ? 'ready' : 'degraded',
      timestamp: new Date().toISOString(),
      uptime: process.uptime(),
      checks: {
        database: dbStatus,
        cache: cacheStatus,
      },
      memory: {
        heapUsed: `${Math.round(memory.heapUsed / 1024 / 1024)}MB`,
        heapTotal: `${Math.round(memory.heapTotal / 1024 / 1024)}MB`,
      },
    },
    message: isReady ? 'Server is ready to accept requests' : 'Server dependencies not ready',
    errors: [],
  });
});

export { healthRouter };
