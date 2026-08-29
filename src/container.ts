import 'reflect-metadata';
import { container } from 'tsyringe';
import { UserRepository } from './infrastructure/database/repositories/UserRepository';
import { CategoryRepository } from './infrastructure/database/repositories/CategoryRepository';
import { ProductRepository } from './infrastructure/database/repositories/ProductRepository';
import { CartRepository } from './infrastructure/database/repositories/CartRepository';
import { CouponRepository } from './infrastructure/database/repositories/CouponRepository';
import { OrderRepository } from './infrastructure/database/repositories/OrderRepository';
import { AuthService } from './application/services/AuthService';
import { UserService } from './application/services/UserService';
import { CategoryService } from './application/services/CategoryService';
import { ProductService } from './application/services/ProductService';
import { CartService } from './application/services/CartService';
import { CouponService } from './application/services/CouponService';
import { OrderService } from './application/services/OrderService';

// ─── Register Repositories ───────────────────────────────────────────────────
container.register('IUserRepository', { useClass: UserRepository });
container.register('UserRepository', { useClass: UserRepository });
container.register('ICategoryRepository', { useClass: CategoryRepository });
container.register('CategoryRepository', { useClass: CategoryRepository });
container.register('IProductRepository', { useClass: ProductRepository });
container.register('ProductRepository', { useClass: ProductRepository });
container.register('ICartRepository', { useClass: CartRepository });
container.register('CartRepository', { useClass: CartRepository });
container.register('ICouponRepository', { useClass: CouponRepository });
container.register('CouponRepository', { useClass: CouponRepository });
container.register('IOrderRepository', { useClass: OrderRepository });
container.register('OrderRepository', { useClass: OrderRepository });

// ─── Register Services ───────────────────────────────────────────────────────
container.register(AuthService, { useClass: AuthService });
container.register(UserService, { useClass: UserService });
container.register(CategoryService, { useClass: CategoryService });
container.register(ProductService, { useClass: ProductService });
container.register(CartService, { useClass: CartService });
container.register(CouponService, { useClass: CouponService });
container.register(OrderService, { useClass: OrderService });

export { container };


