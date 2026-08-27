import 'reflect-metadata';
import { container } from 'tsyringe';
import { UserRepository } from './infrastructure/database/repositories/UserRepository';
import { CategoryRepository } from './infrastructure/database/repositories/CategoryRepository';
import { AuthService } from './application/services/AuthService';
import { UserService } from './application/services/UserService';
import { CategoryService } from './application/services/CategoryService';

// ─── Register Repositories ───────────────────────────────────────────────────
container.register('IUserRepository', { useClass: UserRepository });
container.register('UserRepository', { useClass: UserRepository });
container.register('ICategoryRepository', { useClass: CategoryRepository });
container.register('CategoryRepository', { useClass: CategoryRepository });

// ─── Register Services ───────────────────────────────────────────────────────
container.register(AuthService, { useClass: AuthService });
container.register(UserService, { useClass: UserService });
container.register(CategoryService, { useClass: CategoryService });

export { container };

