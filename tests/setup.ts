process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = 'test-super-secret-jwt-key-for-testing-only-12345';
process.env.MONGODB_URI = 'mongodb://localhost:27017/shopnex-test';
process.env.LOG_LEVEL = 'fatal';

import 'reflect-metadata';
import { container } from '../src/container';
import { UserRole } from '../src/domain/enums/UserRole';
import { InMemoryJobStore } from '../src/infrastructure/jobs/InMemoryJobStore';
import { InMemorySessionRepository } from '../src/infrastructure/sessions/InMemorySessionRepository';
import { InMemoryLoginAttemptStore } from '../src/infrastructure/loginAttempts/InMemoryLoginAttemptStore';
import { InMemoryAuditLogRepository } from '../src/infrastructure/audit/InMemoryAuditLogRepository';

container.registerInstance('AccessUserRepository', {
  findById: async (id: string) => {
    const isAdmin = ['507f1f77bcf86cd799439022', '507f1f77bcf86cd799439099'].includes(id);
    return {
      id,
      email: isAdmin ? 'admin@example.com' : 'customer@example.com',
      firstName: isAdmin ? 'Avery' : 'Casey',
      isActive: true,
      role: isAdmin ? UserRole.ADMIN : UserRole.CUSTOMER,
    };
  },
});

// Background jobs run against an in-memory queue in tests, so no suite needs MongoDB
// just because a service queues an email.
container.registerInstance('IJobStore', new InMemoryJobStore());
container.registerInstance('ISessionRepository', new InMemorySessionRepository());
container.registerInstance('ILoginAttemptStore', new InMemoryLoginAttemptStore());
container.registerInstance('IAuditLogRepository', new InMemoryAuditLogRepository());

jest.setTimeout(60000);
