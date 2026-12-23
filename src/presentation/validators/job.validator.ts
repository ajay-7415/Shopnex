import { z } from 'zod';

export const listDeadJobsSchema = z.object({
  query: z.object({
    limit: z.coerce.number().int().min(1).max(100).optional(),
  }),
});

export const retryJobSchema = z.object({
  params: z.object({
    id: z.string().trim().min(1, 'Job ID is required').max(64),
  }),
});
