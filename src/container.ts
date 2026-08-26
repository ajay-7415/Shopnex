import 'reflect-metadata';
import { container } from 'tsyringe';
import { UserRepository } from './infrastructure/database/repositories/UserRepository';
import { AuthService } from './application/services/AuthService';

// ─── Register Repositories ───────────────────────────────────────────────────
container.register('UserRepository', { useClass: UserRepository });

// ─── Register Services ───────────────────────────────────────────────────────
container.register(AuthService, { useClass: AuthService });

export { container };
