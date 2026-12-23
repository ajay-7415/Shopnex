import { NextFunction, Request, Response } from 'express';
import { container } from 'tsyringe';
import { AuditService } from '../../application/services/AuditService';
import { UserRole } from '../../domain/enums/UserRole';
import { CONSTANTS } from '../../config/constants';

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const STAFF = new Set<string>([UserRole.ADMIN, UserRole.SUPER_ADMIN]);

/** "/api/v1/orders/:id/status" → "orders". */
export function resourceTypeOf(path: string): string {
  const withoutPrefix = path.startsWith(CONSTANTS.API_PREFIX)
    ? path.slice(CONSTANTS.API_PREFIX.length)
    : path;
  return withoutPrefix.split('/').filter(Boolean)[0] ?? 'unknown';
}

/**
 * Records every successful change made by staff. It runs when the handler ends
 * the response, so it sees the user that `authenticate` attached further down
 * the stack, the matched route pattern, and the final status code. The `finish`
 * event would be too late: it never comes if the client disconnects first,
 * although the change has been made.
 */
export function auditTrail(req: Request, res: Response, next: NextFunction): void {
  if (!MUTATING.has(req.method)) return next();

  const body: unknown = req.body;
  const record = (): void => {
    const user = req.user;
    if (!user || !STAFF.has(user.role) || res.statusCode >= 400) return;

    const pattern = `${req.baseUrl}${req.route?.path ?? ''}` || req.originalUrl.split('?')[0];
    const params = req.params as Record<string, string | undefined>;
    void container.resolve(AuditService).record({
      actorId: user.id,
      actorEmail: user.email,
      actorRole: user.role,
      action: `${req.method} ${pattern}`,
      resourceType: resourceTypeOf(pattern),
      resourceId: params.id ?? params.orderId ?? params.productId ?? params.publicId ?? null,
      statusCode: res.statusCode,
      requestId: (req.headers['x-request-id'] as string | undefined) ?? null,
      ip: req.ip ?? null,
      userAgent: req.get('user-agent')?.slice(0, 300) ?? null,
      changes:
        body && typeof body === 'object' && !Buffer.isBuffer(body)
          ? (body as Record<string, unknown>)
          : null,
    });
  };

  const end = res.end;
  res.end = ((...args: Parameters<typeof end>) => {
    record();
    return end.apply(res, args);
  }) as typeof end;
  next();
}
