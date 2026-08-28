import 'reflect-metadata';
import { container } from 'tsyringe';
import { UserRepository } from './infrastructure/database/repositories/UserRepository';
import { CategoryRepository } from './infrastructure/database/repositories/CategoryRepository';
import { ProductRepository } from './infrastructure/database/repositories/ProductRepository';
import { CartRepository } from './infrastructure/database/repositories/CartRepository';
import { AuthService } from './application/services/AuthService';
import { UserService } from './application/services/UserService';
import { CategoryService } from './application/services/CategoryService';
import { ProductService } from './application/services/ProductService';
import { CartService } from './application/services/CartService';

// ─── Register Repositories ───────────────────────────────────────────────────
container.register('IUserRepository', { useClass: UserRepository });
container.register('UserRepository', { useClass: UserRepository });
container.register('ICategoryRepository', { useClass: CategoryRepository });
container.register('CategoryRepository', { useClass: CategoryRepository });
container.register('IProductRepository', { useClass: ProductRepository });
container.register('ProductRepository', { useClass: ProductRepository });
container.register('ICartRepository', { useClass: CartRepository });
container.register('CartRepository', { useClass: CartRepository });

// ─── Register Services ───────────────────────────────────────────────────────
container.register(AuthService, { useClass: AuthService });
container.register(UserService, { useClass: UserService });
container.register(CategoryService, { useClass: CategoryService });
container.register(ProductService, { useClass: ProductService });
container.register(CartService, { useClass: CartService });

export { container };


