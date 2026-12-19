import { inject, injectable } from 'tsyringe';
import { AuditLogQuery, IAuditLogRepository } from '../interfaces/IAuditLogRepository';
import { IAuditLog, NewAuditLog } from '../../domain/entities/AuditLog';
import { logger } from '../../shared/logger/Logger';

const SECRET_KEY =
  /pass(word)?|token|secret|authorization|cookie|card|cvc|cvv|iban|account.?number/i;
const MAX_DEPTH = 4;
const MAX_KEYS = 50;
const MAX_ARRAY = 50;
const MAX_STRING = 500;

/**
 * Copies a request body for the audit trail: secret fields are replaced,
 * long strings and lists are cut, and deep nesting is collapsed, so an audit
 * entry can never leak a password or grow without bound.
 */
export function redactForAudit(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value ?? null;
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value !== 'object') return value;
  if (depth >= MAX_DEPTH) return '[nested]';
  if (Array.isArray(value)) {
    const items = value.slice(0, MAX_ARRAY).map((item) => redactForAudit(item, depth + 1));
    return value.length > MAX_ARRAY ? [...items, `… ${value.length - MAX_ARRAY} more`] : items;
  }
  const out: Record<string, unknown> = {};
  for (const [key, inner] of Object.entries(value).slice(0, MAX_KEYS)) {
    out[key] = SECRET_KEY.test(key) ? '[REDACTED]' : redactForAudit(inner, depth + 1);
  }
  return out;
}

@injectable()
export class AuditService {
  constructor(@inject('IAuditLogRepository') private readonly repository: IAuditLogRepository) {}

  /**
   * Writes an entry. A failure is logged, never thrown, because the change it
   * describes has already been made and the response already sent.
   */
  async record(entry: NewAuditLog): Promise<void> {
    try {
      await this.repository.append({
        ...entry,
        changes: (redactForAudit(entry.changes) as Record<string, unknown> | null) ?? null,
      });
    } catch (error) {
      logger.error(
        { err: error, action: entry.action, actorId: entry.actorId },
        'Audit write failed',
      );
    }
  }

  async search(query: Partial<AuditLogQuery>): Promise<{
    logs: IAuditLog[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
  }> {
    const page = Math.max(1, query.page ?? 1);
    const limit = Math.min(100, Math.max(1, query.limit ?? 20));
    const result = await this.repository.search({ ...query, page, limit });
    return { ...result, page, limit, totalPages: Math.ceil(result.total / limit) || 1 };
  }
}
