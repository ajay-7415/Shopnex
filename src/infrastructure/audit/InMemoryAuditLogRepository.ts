import { randomUUID } from 'node:crypto';
import { IAuditLog, NewAuditLog } from '../../domain/entities/AuditLog';
import {
  AuditLogQuery,
  IAuditLogRepository,
} from '../../application/interfaces/IAuditLogRepository';

/** Process-local audit trail used by tests. */
export class InMemoryAuditLogRepository implements IAuditLogRepository {
  readonly logs: IAuditLog[] = [];

  async append(entry: NewAuditLog): Promise<IAuditLog> {
    const log = { ...entry, id: randomUUID(), createdAt: new Date() };
    this.logs.push(log);
    return log;
  }

  async search(query: AuditLogQuery) {
    const matches = this.logs
      .filter(
        (log) =>
          (!query.actorId || log.actorId === query.actorId) &&
          (!query.resourceType || log.resourceType === query.resourceType) &&
          (!query.resourceId || log.resourceId === query.resourceId) &&
          (!query.action || log.action === query.action) &&
          (!query.from || log.createdAt >= query.from) &&
          (!query.to || log.createdAt <= query.to),
      )
      .reverse();
    const start = (query.page - 1) * query.limit;
    return { logs: matches.slice(start, start + query.limit), total: matches.length };
  }
}
