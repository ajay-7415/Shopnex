import 'reflect-metadata';
import { container } from 'tsyringe';
import { UserRepository } from './infrastructure/database/repositories/UserRepository';
import { AuthService } from './application/services/AuthService';
import { UserService } from './application/services/UserService';

// ─── Register Repositories ───────────────────────────────────────────────────
container.register('IUserRepository', { useClass: UserRepository });
container.register('UserRepository', { useClass: UserRepository });

// ─── Register Services ───────────────────────────────────────────────────────
container.register(AuthService, { useClass: AuthService });
container.register(UserService, { useClass: UserService });

export { container };
