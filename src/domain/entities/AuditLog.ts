/**
 * An append-only record of a change made by staff: who did what, to which
 * record, from where, and what they sent (with secrets removed).
 */
export interface IAuditLog {
  id: string;
  actorId: string;
  actorEmail: string;
  actorRole: string;
  /** Route pattern, for example "PATCH /api/v1/orders/:id/status". */
  action: string;
  resourceType: string;
  resourceId: string | null;
  statusCode: number;
  requestId: string | null;
  ip: string | null;
  userAgent: string | null;
  /** Request body with secrets redacted and size capped. */
  changes: Record<string, unknown> | null;
  createdAt: Date;
}

export type NewAuditLog = Omit<IAuditLog, 'id' | 'createdAt'>;
