import { IAuditLog, NewAuditLog } from '../../domain/entities/AuditLog';

export interface AuditLogQuery {
  actorId?: string;
  resourceType?: string;
  resourceId?: string;
  action?: string;
  from?: Date;
  to?: Date;
  page: number;
  limit: number;
}

export interface IAuditLogRepository {
  append(entry: NewAuditLog): Promise<IAuditLog>;
  search(query: AuditLogQuery): Promise<{ logs: IAuditLog[]; total: number }>;
}
