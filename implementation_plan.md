# E-Commerce REST API — Implementation Plan

A production-grade, buyer-ready **E-Commerce REST API** built with **Node.js + Express + TypeScript + MongoDB**. Designed to sell on marketplaces (CodeCanyon, MicroAcquire, Acquire.com).

## User Review Required

> [!IMPORTANT]
> **Project Name**: Please confirm the project name. I'll use `shopnex-api` as a working name — a modern, brandable name for a marketplace listing.

> [!IMPORTANT]
> **Payment Provider**: Which payment provider do you want?
> - **Stripe** (most popular globally, best for international sales)
> - **Razorpay** (popular in India)
> - **Both** (I can integrate both with a payment adapter pattern)

> [!IMPORTANT]
> **Email Provider**: Which email service?
> - **Nodemailer + SMTP** (generic, works with any provider)
> - **SendGrid**
> - **Resend**

---

## Proposed Architecture

```
shopnex-api/
├── src/
│   ├── config/                    # Environment, DB, constants
│   │   ├── env.ts                 # Zod-validated env config
│   │   ├── database.ts            # MongoDB connection with pooling
│   │   ├── constants.ts           # App-wide constants
│   │   └── index.ts
│   │
│   ├── domain/                    # Entities & business rules
│   │   ├── entities/
│   │   │   ├── User.ts
│   │   │   ├── Product.ts
│   │   │   ├── Category.ts
│   │   │   ├── Cart.ts
│   │   │   ├── Order.ts
│   │   │   ├── Review.ts
│   │   │   ├── Coupon.ts
│   │   │   ├── Address.ts
│   │   │   └── Wishlist.ts
│   │   └── enums/
│   │       ├── OrderStatus.ts
│   │       ├── PaymentStatus.ts
│   │       ├── UserRole.ts
│   │       └── ProductStatus.ts
│   │
│   ├── application/               # Use cases & service layer
│   │   ├── services/
│   │   │   ├── AuthService.ts
│   │   │   ├── UserService.ts
│   │   │   ├── ProductService.ts
│   │   │   ├── CategoryService.ts
│   │   │   ├── CartService.ts
│   │   │   ├── OrderService.ts
│   │   │   ├── PaymentService.ts
│   │   │   ├── ReviewService.ts
│   │   │   ├── CouponService.ts
│   │   │   ├── WishlistService.ts
│   │   │   ├── EmailService.ts
│   │   │   ├── UploadService.ts
│   │   │   └── AnalyticsService.ts
│   │   ├── dtos/
│   │   │   ├── auth.dto.ts
│   │   │   ├── user.dto.ts
│   │   │   ├── product.dto.ts
│   │   │   ├── order.dto.ts
│   │   │   └── ...
│   │   └── interfaces/
│   │       ├── IUserRepository.ts
│   │       ├── IProductRepository.ts
│   │       ├── IOrderRepository.ts
│   │       └── ...
│   │
│   ├── infrastructure/            # Database, external services
│   │   ├── database/
│   │   │   ├── models/
│   │   │   │   ├── UserModel.ts
│   │   │   │   ├── ProductModel.ts
│   │   │   │   ├── CategoryModel.ts
│   │   │   │   ├── CartModel.ts
│   │   │   │   ├── OrderModel.ts
│   │   │   │   ├── ReviewModel.ts
│   │   │   │   ├── CouponModel.ts
│   │   │   │   └── ...
│   │   │   ├── repositories/
│   │   │   │   ├── UserRepository.ts
│   │   │   │   ├── ProductRepository.ts
│   │   │   │   ├── OrderRepository.ts
│   │   │   │   └── ...
│   │   │   └── seeders/
│   │   │       └── seed.ts
│   │   ├── cache/
│   │   │   └── RedisCache.ts
│   │   ├── email/
│   │   │   └── EmailProvider.ts
│   │   └── payment/
│   │       ├── StripeProvider.ts
│   │       └── PaymentAdapter.ts
│   │
│   ├── presentation/              # HTTP layer
│   │   ├── routes/
│   │   │   ├── v1/
│   │   │   │   ├── auth.routes.ts
│   │   │   │   ├── user.routes.ts
│   │   │   │   ├── product.routes.ts
│   │   │   │   ├── category.routes.ts
│   │   │   │   ├── cart.routes.ts
│   │   │   │   ├── order.routes.ts
│   │   │   │   ├── review.routes.ts
│   │   │   │   ├── coupon.routes.ts
│   │   │   │   ├── wishlist.routes.ts
│   │   │   │   ├── upload.routes.ts
│   │   │   │   ├── analytics.routes.ts
│   │   │   │   └── index.ts
│   │   │   └── health.routes.ts
│   │   ├── controllers/
│   │   │   ├── AuthController.ts
│   │   │   ├── UserController.ts
│   │   │   ├── ProductController.ts
│   │   │   ├── CategoryController.ts
│   │   │   ├── CartController.ts
│   │   │   ├── OrderController.ts
│   │   │   ├── ReviewController.ts
│   │   │   ├── CouponController.ts
│   │   │   ├── WishlistController.ts
│   │   │   ├── UploadController.ts
│   │   │   └── AnalyticsController.ts
│   │   ├── middleware/
│   │   │   ├── auth.middleware.ts
│   │   │   ├── rbac.middleware.ts
│   │   │   ├── validate.middleware.ts
│   │   │   ├── rateLimiter.middleware.ts
│   │   │   ├── requestId.middleware.ts
│   │   │   └── upload.middleware.ts
│   │   └── validators/
│   │       ├── auth.validator.ts
│   │       ├── product.validator.ts
│   │       ├── order.validator.ts
│   │       └── ...
│   │
│   ├── shared/                    # Cross-cutting concerns
│   │   ├── errors/
│   │   │   ├── AppError.ts
│   │   │   ├── ValidationError.ts
│   │   │   ├── AuthenticationError.ts
│   │   │   ├── NotFoundError.ts
│   │   │   └── errorHandler.ts
│   │   ├── logger/
│   │   │   └── Logger.ts
│   │   ├── utils/
│   │   │   ├── asyncHandler.ts
│   │   │   ├── apiResponse.ts
│   │   │   ├── pagination.ts
│   │   │   └── slugify.ts
│   │   └── types/
│   │       └── express.d.ts
│   │
│   ├── container.ts               # Dependency injection container
│   ├── app.ts                     # Express app setup
│   └── server.ts                  # Server entry point
│
├── tests/
│   ├── unit/
│   │   ├── services/
│   │   │   ├── AuthService.test.ts
│   │   │   ├── ProductService.test.ts
│   │   │   ├── OrderService.test.ts
│   │   │   ├── CartService.test.ts
│   │   │   ├── PaymentService.test.ts
│   │   │   └── ...
│   │   └── utils/
│   │       └── pagination.test.ts
│   ├── integration/
│   │   ├── auth.test.ts
│   │   ├── products.test.ts
│   │   ├── orders.test.ts
│   │   ├── cart.test.ts
│   │   ├── reviews.test.ts
│   │   ├── coupons.test.ts
│   │   └── ...
│   ├── helpers/
│   │   ├── setup.ts
│   │   ├── teardown.ts
│   │   ├── factories/
│   │   │   ├── userFactory.ts
│   │   │   ├── productFactory.ts
│   │   │   └── orderFactory.ts
│   │   └── mocks/
│   │       ├── paymentMock.ts
│   │       └── emailMock.ts
│   └── jest.config.ts
│
├── scripts/
│   └── seed.ts
├── docs/
│   └── api/
│       └── openapi.yaml
├── .github/
│   └── workflows/
│       └── ci.yml
├── .env.example
├── .gitignore
├── .eslintrc.json
├── .prettierrc
├── docker-compose.yml
├── Dockerfile
├── CONTRIBUTING.md
├── CHANGELOG.md
├── README.md
├── tsconfig.json
├── package.json
└── jest.config.ts
```

---

## Proposed Features (21 Modules)

### Core Commerce
| # | Feature | Endpoints | Priority |
|---|---------|-----------|----------|
| 1 | **Auth** (register, login, logout, refresh, forgot/reset password, email verification) | 8 | 🔴 |
| 2 | **Users** (profile CRUD, admin user management, address book) | 7 | 🔴 |
| 3 | **Products** (CRUD, search, filter, sort, pagination, image upload, variants, SKU) | 10 | 🔴 |
| 4 | **Categories** (CRUD, nested categories, product count) | 5 | 🔴 |
| 5 | **Cart** (add/remove/update items, clear, get cart with totals) | 5 | 🔴 |
| 6 | **Orders** (create from cart, order history, status tracking, cancel) | 7 | 🔴 |
| 7 | **Payments** (checkout, webhook handling, refunds, payment history) | 5 | 🔴 |

### Extended Commerce
| # | Feature | Endpoints | Priority |
|---|---------|-----------|----------|
| 8 | **Reviews & Ratings** (CRUD, product average rating, moderation) | 5 | 🟠 |
| 9 | **Coupons & Discounts** (CRUD, validate, apply to cart, usage limits) | 5 | 🟠 |
| 10 | **Wishlist** (add/remove, get list, move to cart) | 4 | 🟠 |
| 11 | **Inventory** (stock tracking, low-stock alerts, bulk update) | 4 | 🟠 |

### Platform Features
| # | Feature | Endpoints | Priority |
|---|---------|-----------|----------|
| 12 | **File Upload** (image upload via Multer + Cloudinary/S3 adapter) | 2 | 🟠 |
| 13 | **Admin Analytics** (revenue, orders, top products, user stats) | 5 | 🟡 |
| 14 | **Email Notifications** (order confirmation, shipping, password reset) | Service | 🟠 |
| 15 | **Health Checks** (`/health`, `/ready`) | 2 | 🟡 |

### Infrastructure
| # | Feature | Details | Priority |
|---|---------|---------|----------|
| 16 | **Rate Limiting** (per-route, per-user, global) | Middleware | 🔴 |
| 17 | **Redis Caching** (products, categories, sessions) | Service | 🟠 |
| 18 | **Structured Logging** (Winston/Pino, JSON, correlation IDs) | Cross-cutting | 🔴 |
| 19 | **CI/CD** (GitHub Actions: lint → test → coverage → build) | Pipeline | 🔴 |
| 20 | **Docker** (multi-stage Dockerfile + docker-compose) | DevOps | 🟠 |
| 21 | **Swagger/OpenAPI** (auto-generated API docs) | Documentation | 🟠 |

**Total: ~80+ endpoints across 15 resource modules**

---

## Tech Stack & Key Dependencies

| Category | Package | Purpose |
|----------|---------|---------|
| Runtime | `typescript`, `ts-node`, `tsx` | TypeScript compilation |
| Framework | `express` | HTTP framework |
| Database | `mongoose` | MongoDB ODM |
| Validation | `zod` | Schema validation (env + request) |
| Auth | `jsonwebtoken`, `bcryptjs` | JWT + password hashing |
| Cache | `ioredis` | Redis client |
| Logging | `pino` / `winston` | Structured JSON logging |
| Security | `helmet`, `cors`, `express-rate-limit`, `express-mongo-sanitize` | Security middleware |
| Upload | `multer`, `cloudinary` | File uploads |
| Payment | `stripe` | Payment processing |
| Email | `nodemailer` | Email sending |
| API Docs | `swagger-jsdoc`, `swagger-ui-express` | OpenAPI docs |
| Testing | `jest`, `supertest`, `mongodb-memory-server` | Test suite |
| Linting | `eslint`, `prettier` | Code quality |
| DI | `tsyringe` | Dependency injection |
| Misc | `uuid`, `slugify`, `dotenv` | Utilities |

---

## Execution Order (Feature-by-Feature Commits)

Following the GEMINI.md rule: **build feature → write tests → verify → commit**

| Phase | Feature | Commit Message |
|-------|---------|----------------|
| 1 | Project scaffold + config + DI container | `feat: initialize project with TypeScript, Express, MongoDB config` |
| 2 | Shared errors + logger + response utils | `feat: add error hierarchy, structured logger, and API response helpers` |
| 3 | Auth module (register, login, refresh, logout) | `feat: implement authentication with JWT and refresh tokens` |
| 4 | User module (profile, admin CRUD, addresses) | `feat: add user profile management and admin user CRUD` |
| 5 | Category module (CRUD, nested) | `feat: add category management with nested categories` |
| 6 | Product module (CRUD, search, filter, variants) | `feat: add product catalog with search, filtering, and variants` |
| 7 | Cart module (add, remove, update, clear) | `feat: add shopping cart with item management` |
| 8 | Coupon module (CRUD, validate, apply) | `feat: add coupon system with validation and usage limits` |
| 9 | Order module (create, history, status, cancel) | `feat: add order management with status tracking` |
| 10 | Payment module (Stripe checkout, webhooks, refunds) | `feat: integrate Stripe payments with webhook handling` |
| 11 | Review module (CRUD, ratings, moderation) | `feat: add product reviews and ratings system` |
| 12 | Wishlist module | `feat: add wishlist functionality` |
| 13 | File upload module (Multer + Cloudinary adapter) | `feat: add image upload with Cloudinary integration` |
| 14 | Email service (templates, order notifications) | `feat: add email notification service` |
| 15 | Admin analytics (revenue, orders, users) | `feat: add admin analytics dashboard endpoints` |
| 16 | Redis caching layer | `feat: add Redis caching for products and categories` |
| 17 | Swagger/OpenAPI docs | `docs: add OpenAPI specification and Swagger UI` |
| 18 | Docker + docker-compose | `chore: add Dockerfile and docker-compose for local dev` |
| 19 | CI/CD pipeline (GitHub Actions) | `ci: add GitHub Actions pipeline with lint, test, coverage, build` |
| 20 | README + CONTRIBUTING + CHANGELOG | `docs: add comprehensive README, CONTRIBUTING, and CHANGELOG` |
| 21 | Database seeder | `feat: add database seeder with sample data` |
| 22 | Final audit + security hardening | `security: audit secrets, harden CORS, add security headers` |

Each phase = **build → test → verify all tests pass → commit** (never a giant commit)

---

## Verification Plan

### Automated Tests
```bash
npm test                  # Run full test suite
npm run test:coverage     # Run with coverage report (target: 70%+)
npm run lint              # ESLint check
npm run build             # TypeScript compilation
```

### Manual Verification
- Fresh clone → `npm install` → `npm run dev` → server starts
- `npm test` → all tests pass
- `npm run build` → zero errors
- `docker-compose up` → app + MongoDB + Redis running
- Swagger UI accessible at `/api/docs`
- Health check at `/health` returns 200
