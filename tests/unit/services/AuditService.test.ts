import { AuditService, redactForAudit } from '../../../src/application/services/AuditService';
import { InMemoryAuditLogRepository } from '../../../src/infrastructure/audit/InMemoryAuditLogRepository';
import { resourceTypeOf } from '../../../src/presentation/middleware/audit.middleware';

const entry = {
  actorId: 'admin-1',
  actorEmail: 'admin@example.com',
  actorRole: 'admin',
  action: 'PATCH /api/v1/orders/:id/status',
  resourceType: 'orders',
  resourceId: 'o1',
  statusCode: 200,
  requestId: 'req-1',
  ip: '10.0.0.1',
  userAgent: 'jest',
  changes: { status: 'SHIPPED' },
};

describe('redactForAudit', () => {
  it('replaces secret fields at any depth', () => {
    expect(
      redactForAudit({
        email: 'a@b.c',
        password: 'p',
        profile: { newPassword: 'x', apiToken: 't', card: { number: '4242' } },
      }),
    ).toEqual({
      email: 'a@b.c',
      password: '[REDACTED]',
      profile: { newPassword: '[REDACTED]', apiToken: '[REDACTED]', card: '[REDACTED]' },
    });
  });

  it('caps long strings, long lists and deep nesting', () => {
    const out = redactForAudit({
      note: 'x'.repeat(600),
      ids: Array.from({ length: 60 }, (_, i) => i),
      a: { b: { c: { d: { e: 1 } } } },
    }) as Record<string, any>;

    expect(out.note).toHaveLength(501);
    expect(out.ids).toHaveLength(51);
    expect(out.ids[50]).toBe('… 10 more');
    expect(out.a.b.c.d).toBe('[nested]');
  });

  it('keeps plain values as they are', () => {
    expect(redactForAudit(null)).toBeNull();
    expect(redactForAudit(5)).toBe(5);
    expect(redactForAudit(true)).toBe(true);
  });
});

describe('AuditService', () => {
  it('stores a redacted copy of the change', async () => {
    const repo = new InMemoryAuditLogRepository();
    await new AuditService(repo).record({ ...entry, changes: { password: 'secret', status: 'X' } });
    expect(repo.logs[0].changes).toEqual({ password: '[REDACTED]', status: 'X' });
  });

  it('never throws when the write fails', async () => {
    const service = new AuditService({
      append: jest.fn().mockRejectedValue(new Error('db down')),
      search: jest.fn(),
    });
    await expect(service.record(entry)).resolves.toBeUndefined();
  });

  it('filters and pages the trail, newest first', async () => {
    const repo = new InMemoryAuditLogRepository();
    const service = new AuditService(repo);
    await service.record(entry);
    await service.record({ ...entry, resourceId: 'o2' });
    await service.record({ ...entry, actorId: 'admin-2', resourceType: 'products' });

    const forOrders = await service.search({ resourceType: 'orders', limit: 1 });
    expect(forOrders).toMatchObject({ total: 2, totalPages: 2, limit: 1 });
    expect(forOrders.logs[0].resourceId).toBe('o2');

    const byActor = await service.search({ actorId: 'admin-2' });
    expect(byActor.logs).toHaveLength(1);
  });
});

describe('resourceTypeOf', () => {
  it.each([
    ['/api/v1/orders/:id/status', 'orders'],
    ['/api/v1/products', 'products'],
    ['/health', 'health'],
    ['', 'unknown'],
  ])('%s → %s', (path, expected) => {
    expect(resourceTypeOf(path)).toBe(expected);
  });
});
