import { MongoTransactionRunner } from './infrastructure/database/MongoTransactionRunner';
import 'reflect-metadata';
import { MongoWebhookReceiptStore } from './infrastructure/database/MongoWebhookReceiptStore';
import { container, Lifecycle } from 'tsyringe';
import { UserRepository } from './infrastructure/database/repositories/UserRepository';
import { CategoryRepository } from './infrastructure/database/repositories/CategoryRepository';
import { ProductRepository } from './infrastructure/database/repositories/ProductRepository';
import { CartRepository } from './infrastructure/database/repositories/CartRepository';
import { CouponRepository } from './infrastructure/database/repositories/CouponRepository';
import { OrderRepository } from './infrastructure/database/repositories/OrderRepository';
import { PaymentRepository } from './infrastructure/database/repositories/PaymentRepository';
import { StripeConnection } from './infrastructure/payment/StripeConnection';
import { StripePaymentLedger } from './infrastructure/payment/StripePaymentLedger';
import { StripeProvider } from './infrastructure/payment/StripeProvider';
import { AuthService } from './application/services/AuthService';
import { UserService } from './application/services/UserService';
import { CategoryService } from './application/services/CategoryService';
import { ProductService } from './application/services/ProductService';
import { CartService } from './application/services/CartService';
import { CouponService } from './application/services/CouponService';
import { OrderCancellationService } from './application/services/OrderCancellationService';
import { UnpaidOrderExpiryService } from './application/services/UnpaidOrderExpiryService';
import { OrderService } from './application/services/OrderService';
import { PaymentService } from './application/services/PaymentService';
import { PaymentReconciliationRepository } from './infrastructure/database/repositories/PaymentReconciliationRepository';
import { PaymentReconciliationService } from './application/services/PaymentReconciliationService';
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
import { RedisRateLimitCounter } from './infrastructure/rateLimit/RedisRateLimitCounter';
import { InventoryService } from './application/services/InventoryService';
import { MongoJobStore } from './infrastructure/jobs/MongoJobStore';
import { NotificationService } from './application/services/NotificationService';
import { EmailJobHandlers } from './application/jobs/EmailJobHandlers';
import { MongoSessionRepository } from './infrastructure/sessions/MongoSessionRepository';
import { MongoLoginAttemptStore } from './infrastructure/loginAttempts/MongoLoginAttemptStore';
import { SessionService } from './application/services/SessionService';
import { EmailVerificationService } from './application/services/EmailVerificationService';
import { ReturnRepository } from './infrastructure/database/repositories/ReturnRepository';
import { ReturnService } from './application/services/ReturnService';
import { MongoAuditLogRepository } from './infrastructure/audit/MongoAuditLogRepository';
import { AuditService } from './application/services/AuditService';

// ─── Register Repositories ───────────────────────────────────────────────────
container.register('IUserRepository', { useClass: UserRepository });
container.register('UserRepository', { useClass: UserRepository });
container.register('AccessUserRepository', { useClass: UserRepository });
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
container.register('IPaymentReconciliationRepository', {
  useClass: PaymentReconciliationRepository,
});
container.register('IReviewRepository', { useClass: ReviewRepository });
container.register('ReviewRepository', { useClass: ReviewRepository });
container.register('IWishlistRepository', { useClass: WishlistRepository });
container.register('WishlistRepository', { useClass: WishlistRepository });
container.register('IAnalyticsRepository', { useClass: AnalyticsRepository });
container.register('IReturnRepository', { useClass: ReturnRepository });
container.register('IAuditLogRepository', { useClass: MongoAuditLogRepository });
container.register('AnalyticsRepository', { useClass: AnalyticsRepository });

// ─── Register Providers & Services ──────────────────────────────────────────
container.register('IStorageProvider', { useClass: CloudinaryProvider });
container.register(CloudinaryProvider, { useClass: CloudinaryProvider });
// Shared so each request reuses the provider's connections instead of opening its own.
container.registerSingleton(StripeConnection);
container.registerSingleton(StripeProvider);
container.register('IPaymentLedger', { useClass: StripePaymentLedger });
container.register('ISessionRepository', { useClass: MongoSessionRepository });
container.register('ILoginAttemptStore', { useClass: MongoLoginAttemptStore });
container.register(SessionService, { useClass: SessionService });
container.register(EmailVerificationService, { useClass: EmailVerificationService });
container.register(AuthService, { useClass: AuthService });
container.register(UserService, { useClass: UserService });
container.register(CategoryService, { useClass: CategoryService });
container.register(ProductService, { useClass: ProductService });
container.register(CartService, { useClass: CartService });
container.register(CouponService, { useClass: CouponService });
container.register('ITransactionRunner', { useClass: MongoTransactionRunner });
container.register(OrderCancellationService, { useClass: OrderCancellationService });
container.register(UnpaidOrderExpiryService, { useClass: UnpaidOrderExpiryService });
container.register(OrderService, { useClass: OrderService });
container.register('IWebhookReceiptStore', { useClass: MongoWebhookReceiptStore });
container.register(PaymentService, { useClass: PaymentService });
container.register(PaymentReconciliationService, { useClass: PaymentReconciliationService });
container.register(ReviewService, { useClass: ReviewService });
container.register(WishlistService, { useClass: WishlistService });
container.register(UploadService, { useClass: UploadService });
container.register(
  'IEmailService',
  { useClass: NodemailerService },
  { lifecycle: Lifecycle.Singleton },
);
container.register(AnalyticsService, { useClass: AnalyticsService });
container.registerSingleton(RedisCacheService);
container.register('ICacheService', { useToken: RedisCacheService });
container.registerSingleton(RedisRateLimitCounter);
container.register('IRateLimitCounter', { useToken: RedisRateLimitCounter });
container.register(InventoryService, { useClass: InventoryService });
container.register(ReturnService, { useClass: ReturnService });
container.register(AuditService, { useClass: AuditService });

// ─── Background Jobs ─────────────────────────────────────────────────────────
container.registerSingleton(MongoJobStore);
container.register('IJobStore', { useToken: MongoJobStore });
container.register('IJobQueue', { useToken: 'IJobStore' });
container.register(NotificationService, { useClass: NotificationService });
container.register(EmailJobHandlers, { useClass: EmailJobHandlers });

export { container };
