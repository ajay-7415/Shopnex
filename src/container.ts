import 'reflect-metadata';
import { container } from 'tsyringe';

/**
 * Dependency Injection container setup.
 * Registers all services, repositories, and providers.
 * Services are resolved via constructor injection using tsyringe decorators.
 *
 * Usage in services: @injectable() and @inject("TokenName")
 * Usage in controllers: container.resolve(ServiceClass)
 *
 * Registrations are added as modules are built (Phase 3+).
 */

// ─── Register config tokens ─────────────────────────────────────────────────
// These will be populated as we add modules:
// container.register('UserRepository', { useClass: UserRepository });
// container.register('AuthService', { useClass: AuthService });
// etc.

export { container };
