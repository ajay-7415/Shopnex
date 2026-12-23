import { z } from 'zod';

export const searchAuditLogsSchema = z.object({
  query: z.object({
    actorId: z.string().trim().max(64).optional(),
    resourceType: z.string().trim().max(64).optional(),
    resourceId: z.string().trim().max(64).optional(),
    action: z.string().trim().max(200).optional(),
    from: z.coerce.date().optional(),
    to: z.coerce.date().optional(),
    page: z.coerce.number().int().min(1).optional(),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});
