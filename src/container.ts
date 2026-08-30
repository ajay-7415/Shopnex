import 'reflect-metadata';
import { container } from 'tsyringe';
import { UserRepository } from './infrastructure/database/repositories/UserRepository';
import { CategoryRepository } from './infrastructure/database/repositories/CategoryRepository';
import { ProductRepository } from './infrastructure/database/repositories/ProductRepository';
import { CartRepository } from './infrastructure/database/repositories/CartRepository';
import { CouponRepository } from './infrastructure/database/repositories/CouponRepository';
import { OrderRepository } from './infrastructure/database/repositories/OrderRepository';
import { PaymentRepository } from './infrastructure/database/repositories/PaymentRepository';
import { StripeProvider } from './infrastructure/payment/StripeProvider';
import { AuthService } from './application/services/AuthService';
import { UserService } from './application/services/UserService';
import { CategoryService } from './application/services/CategoryService';
import { ProductService } from './application/services/ProductService';
import { CartService } from './application/services/CartService';
import { CouponService } from './application/services/CouponService';
import { OrderService } from './application/services/OrderService';
import { PaymentService } from './application/services/PaymentService';
import { ReviewRepository } from './infrastructure/database/repositories/ReviewRepository';
import { ReviewService } from './application/services/ReviewService';
import { WishlistRepository } from './infrastructure/database/repositories/WishlistRepository';
import { WishlistService } from './application/services/WishlistService';
import { CloudinaryProvider } from './infrastructure/storage/CloudinaryProvider';
import { UploadService } from './application/services/UploadService';
import { NodemailerService } from './infrastructure/email/NodemailerService';
import { AnalyticsRepository } from './infrastructure/database/repositories/AnalyticsRepository';
import { AnalyticsService } from './application/services/AnalyticsService';
import { RedisCacheService } from './infrastructure/cache/RedisCacheService';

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
container.register('IPaymentRepository', { useClass: PaymentRepository });
container.register('PaymentRepository', { useClass: PaymentRepository });
container.register('IReviewRepository', { useClass: ReviewRepository });
container.register('ReviewRepository', { useClass: ReviewRepository });
container.register('IWishlistRepository', { useClass: WishlistRepository });
container.register('WishlistRepository', { useClass: WishlistRepository });
container.register('IAnalyticsRepository', { useClass: AnalyticsRepository });
container.register('AnalyticsRepository', { useClass: AnalyticsRepository });

// ─── Register Providers & Services ──────────────────────────────────────────
container.register('IStorageProvider', { useClass: CloudinaryProvider });
container.register(CloudinaryProvider, { useClass: CloudinaryProvider });
container.register(StripeProvider, { useClass: StripeProvider });
container.register(AuthService, { useClass: AuthService });
container.register(UserService, { useClass: UserService });
container.register(CategoryService, { useClass: CategoryService });
container.register(ProductService, { useClass: ProductService });
container.register(CartService, { useClass: CartService });
container.register(CouponService, { useClass: CouponService });
container.register(OrderService, { useClass: OrderService });
container.register(PaymentService, { useClass: PaymentService });
container.register(ReviewService, { useClass: ReviewService });
container.register(WishlistService, { useClass: WishlistService });
container.register(UploadService, { useClass: UploadService });
container.register('IEmailService', { useClass: NodemailerService });
container.register(NodemailerService, { useClass: NodemailerService });
container.register(AnalyticsService, { useClass: AnalyticsService });
container.register('ICacheService', { useClass: RedisCacheService });
container.register(RedisCacheService, { useClass: RedisCacheService });

export { container };


