# ShopNex API — Build Progress

## Phase 1: Project Scaffold

- [ ] Initialize npm project with TypeScript
- [ ] Configure tsconfig, ESLint, Prettier
- [ ] Set up Express app skeleton
- [ ] Set up MongoDB connection with Mongoose
- [ ] Set up Zod-validated environment config
- [ ] Set up dependency injection container (tsyringe)
- [ ] Add .env.example, .gitignore
- [ ] Verify: `npm install` + `npm run build` works

## Phase 2: Shared Infrastructure

- [ ] Custom error hierarchy (AppError, ValidationError, etc.)
- [ ] Global error handler middleware
- [ ] Structured logger (Pino)
- [ ] API response helpers
- [ ] Async handler wrapper
- [ ] Request ID middleware
- [ ] Pagination utility
- [ ] Tests for shared utilities
- [ ] Verify: tests pass

## Phase 3: Auth Module

- [ ] User model + repository
- [ ] Auth service (register, login, refresh, logout, forgot/reset password)
- [ ] Auth controller + routes
- [ ] Auth validators (Zod)
- [ ] Auth middleware (JWT verification)
- [ ] RBAC middleware
- [ ] Unit tests for AuthService
- [ ] Integration tests for auth routes
- [ ] Verify: all tests pass

## Phase 4–22: Remaining Modules

- [ ] User module
- [ ] Category module
- [ ] Product module
- [ ] Cart module
- [ ] Coupon module
- [ ] Order module
- [ ] Payment module (Stripe)
- [ ] Review module
- [ ] Wishlist module
- [ ] File upload module
- [ ] Email service
- [ ] Admin analytics
- [x] Redis caching
- [x] Swagger/OpenAPI docs
- [x] Docker + docker-compose
- [x] CI/CD (GitHub Actions)
- [x] README + CONTRIBUTING + CHANGELOG
- [x] Database seeder
- [x] Final audit + security hardening
