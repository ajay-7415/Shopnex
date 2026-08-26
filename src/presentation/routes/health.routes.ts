import { Router, Request, Response } from 'express';

const healthRouter = Router();

/**
 * @swagger
 * /health:
 *   get:
 *     summary: Liveness check
 *     description: Returns 200 if the server is running
 *     responses:
 *       200:
 *         description: Server is healthy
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
 *     summary: Readiness check
 *     description: Returns 200 if the server is ready to accept requests
 *     responses:
 *       200:
 *         description: Server is ready
 */
healthRouter.get('/ready', (_req: Request, res: Response) => {
  // In later phases, this will check DB and Redis connectivity
  res.status(200).json({
    success: true,
    data: {
      status: 'ready',
      timestamp: new Date().toISOString(),
    },
    message: 'Server is ready',
    errors: [],
  });
});

export { healthRouter };
