# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

---

## [Unreleased]

### Added

- Payment reconciliation: a read-only comparison of payments and orders with Stripe, on a schedule (`PAYMENT_RECONCILIATION_INTERVAL_MINUTES`, off by default) or through `/api/v1/payment-reconciliation`.
- `npm run simulate:checkout` runs buyers, staff and injected failures against the real services and checks every order. See `docs/checkout-under-failure.md`.
- `POST /coupons/validate` accepts the cart's `items` and then previews the exact discount of a limited coupon.
- Staff audit trail: every successful admin change is recorded with actor, route, record, request id and a redacted copy of the request body. Entries are immutable, searchable at `/api/v1/audit-logs`, and expire after `AUDIT_RETENTION_DAYS`.
- Returns: customers request returns on delivered orders within 30 days; admins approve, reject, receive (with optional restock) and refund through Stripe or record a cash refund. Refunds share the order discount by line value, and each step emails the customer.
- Device sessions with single-use refresh tokens: list and sign out devices, sign out everywhere, and automatic sign-out of all devices when a used refresh token is replayed. Password changes and resets revoke other sessions.
- Email verification: sign-up sends a 24-hour confirmation link (only its hash is stored), with verify and resend endpoints. `REQUIRE_VERIFIED_EMAIL=true` blocks checkout for unconfirmed accounts.
- Background job queue backed by MongoDB with retries, exponential backoff, dead jobs and admin endpoints (`/api/v1/jobs`). Welcome, order confirmation, order status and password reset emails are now queued in the same transaction as the change and sent by a worker.
- Cash-on-delivery checkout, customer order tracking, and printable receipts for paid orders.
- Admin CSV export for product catalog pages and a Postman checkout walkthrough.
- Compose CI checks for repeatable demo seeding and concurrent orders competing for the same stock.
- Admins can list and open draft, archived, and inactive products (`GET /products/admin/all`, `GET /products/admin/:id`).
- Customers get welcome, order confirmation, and order status emails.
- Admins can clear compare-at and cost prices, and lift coupon limits, by sending `null`.
- Moving a wishlist item to the cart accepts a `variantId`.
- `UNPAID_ORDER_TTL_MINUTES` cancels Stripe orders left unpaid for that long and returns their stock. Off by default.
- Prometheus metrics at `/metrics`, on when `METRICS_TOKEN` is set.
- `MONGODB_MAX_POOL_SIZE` sets the database connections per instance. Requests that wait 10 seconds for one get a 503.
- A load test and a query audit (`npm run loadtest`, `npm run loadtest:queries`), with results in `docs/PERFORMANCE.md`.

### Fixed

- A coupon limited to products or categories discounts only the matching items instead of the whole order.
- Two simultaneous requests can no longer return the same item twice.
- A refund whose answer was lost can be repeated with its `Idempotency-Key` without paying twice, even after a webhook recorded it. A key reused for another amount is refused.
- A refund that Stripe reports before its payment is no longer forgotten.
- A checkout whose answer was lost continues in the same Stripe session, also from another device.
- The reason of a refund is stored with the payment and shown to admins.
- A background worker that lost its lease can no longer reopen a finished job, and a repeated dedupe key no longer aborts a transaction.
- Return emails are queued in the same transaction as the status change.
- Rate limits now cover change-password, checkout sessions, the Stripe webhook and uploads, keyed per account where the user is signed in.
- One-per-customer coupons are enforced at checkout and in coupon validation.
- Reviews are verified against delivered orders; other reviews wait for moderation.
- Uploads are checked by their real bytes and stored under random server-side names.
- CORS rejects wildcard credentials and answers blocked origins with 403. `JWT_SECRET` must be 32+ characters. Logs redact secrets. Redis supports TLS.
- Order creation, inventory updates, coupon redemption, and cart clearing use a MongoDB transaction.
- Stripe webhooks verify signatures and process each event once. Checkout reuses open Stripe sessions, and refunds reconcile against Stripe's cumulative total.
- Public registration assigns the customer role. Profile updates only accept editable fields. Password resets use email, and access and refresh tokens have distinct purposes.
- Coupons enforce their per-customer limit, and cancelled orders give their redemption back.
- Product updates keep variant ids and omitted variant fields, and update the stock status.
- Items added to a cart at the same time are all kept.
- Reviews update the product's average rating and review count, and show the reviewer's first name.
- Categories report how many products shoppers can see in them.
- Deleted products can be removed from a wishlist.
- Emails and Stripe checkout link to `FRONTEND_URL`, or to `APP_URL` without one.
- Variant SKUs are unique within a product, and the product's stock is always the sum of its variants.
- Fully discounted orders can be cancelled.
- Refunded orders can be cancelled to return their stock, and orders with a zero total complete.
- Reviews are marked as verified purchases only when the customer paid for the product.
- Stripe webhooks are exempt from the per-IP rate limit.
- The cache reconnects to Redis after an outage and reports itself as degraded meanwhile.
- Demo seeding preserves existing records. Source archives exclude internal audit reports.

### Changed

- `JWT_SECRET` must have at least 32 characters when `NODE_ENV` is `production` or `staging`.
- Orders only move forward in status. `REFUNDED` is set by a refund, not by a status update.
- Responses are compressed. Public product and category responses may be cached for 30 seconds, the category tree is cached for up to a minute, and product counts can lag by up to two.
- The total of an unfiltered product list is shared for 30 seconds, and the revenue overview and top products for 60. Filtered and admin lists stay exact.
- Passwords are hashed with native `bcrypt`, so signing in no longer holds up other requests. Existing passwords keep working.
- Adding a product with variants to the cart requires a `variantId`, as checkout does.
- Stock updates that set only the total of a product with variants are refused.
- Reusing a refresh token more than ten seconds after it was replaced ends the session, and changing a password invalidates existing access tokens.
- Admins cannot change or delete super admin accounts or grant that role.
- `sortBy` accepts a fixed list of fields, list pages hold at most 100 entries, and JSON bodies are limited to 1 MB.
- Rejected origins return 403, oversized uploads 413, and uploads must contain real image data.

### Security

- Every route has a declared access policy, and tests check it against six kinds of callers. Super admins can open any customer's return.
- Signing a device out stops its access token at once. Older refresh tokens are accepted once even when sent in parallel.
- Email links are created while the email is sent, so the job queue holds no tokens. Changing the password cancels an open reset link.
- A paused sign-in gets the same answer as a wrong password. New passwords can have at most 72 bytes, which is all bcrypt reads.
- `successUrl` and `cancelUrl` must lead to `FRONTEND_URL`, `APP_URL` or an origin in `CORS_ORIGIN`.
- Staff changes are recorded even if the client disconnects before the answer.
- Deeply nested bodies get 400, inline scripts are blocked, unpublished products cannot be added to a wishlist, and the user list sorts only by fields it shows. A cart holds 100 different items and an address book 20 addresses.
- Failed sign-ins pause only the network they come from. The whole account pauses after 50 failures from all networks. Users no longer show `loginAttempts` and `lockUntil`.
- Rate limits are shared between API processes through Redis, and counted per process while it is unavailable.
- Only admins can upload images, into the `products` or `categories` folder.
- CI runs actions pinned to commits. The container's files are read-only for the API.
- Refresh tokens are stored as hashes. Login lockout counts parallel attempts, and a failed login or password reset no longer reveals whether the email is registered. A locked account still says so.
- Credentials are redacted from logs, and unexpected errors hide their details outside development and test.

## [1.1.0] - 2026-09-01

### Added

- **Inventory Management Engine**: Dedicated Inventory domain service and controller for real-time stock tracking, low-stock threshold alert retrieval (`GET /api/v1/inventory/low-stock`), individual stock updates (`PATCH /api/v1/inventory/:id`), and bulk SKU adjustments (`POST /api/v1/inventory/bulk-update`).
- **Inventory OpenAPI Specifications**: Complete OpenAPI 3.0 JSDoc annotations covering all inventory endpoints with request/response schemas in `swagger.schemas.ts`.
- **Analytics & Admin Dashboard**: Executive telemetry, revenue aggregations, and order metrics endpoints (`/api/v1/analytics`).
- **Transactional Email Service**: Nodemailer email delivery engine with HTML templates for order confirmations, welcome emails, and password resets.
- **Cloudinary Image Uploads**: Secure multipart/form-data image uploads with file size and MIME-type validation (`/api/v1/uploads/image`).
- **Order Pricing & Coupon Engine**: Extracted pure calculation and coupon validation logic into `OrderPricingCalculator` domain service, bringing full source code into strict compliance with the 300 LOC file limit and 100 LOC route limit.
- **Automated Test Suite Expansion**: Comprehensive unit and integration tests across all modules (43 test suites, 406 tests with >94% coverage).

### Security

- Hardened Helmet Content Security Policy (CSP), HSTS preloading, cross-origin resource policy, and referrer policy.
- Dynamic CORS origin validation against allowed whitelist with regex matchers.
- NoSQL injection prevention with query sanitization middleware.

## [1.0.0] - 2026-08-31

### Added

- **Core Architecture**: Layered clean architecture with presentation, application, domain, and infrastructure layers.
- **Authentication**: JWT access token lifecycle, password hashing via bcrypt, user registration and login endpoints.
- **User Management**: Profile retrieval, user updates, and role-based permissions (`ADMIN`, `USER`).
- **Product Catalog**: Full product CRUD with pagination, category filtering, search, and price range filtering.
- **Category System**: Hierarchical category management with slug validation and product associations.
- **Shopping Cart**: Real-time user cart management with atomic item additions, quantity adjustments, and removals.
- **Order Processing**: Checkout workflow with inventory decrement, total calculation, and status state machine (`PENDING`, `PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`).
- **Coupon & Discounts**: Percentage and fixed discount coupon engine with minimum order constraints and expiry enforcement.
- **Multi-Tier Caching**: High-performance Redis caching layer with automated invalidation hooks and cache hit metrics.
- **OpenAPI & Swagger Documentation**: Interactive Swagger UI mounted at `/api/docs` and exported OpenAPI 3.0 specification.
- **Containerization**: Multi-stage production `Dockerfile` running as non-root `USER node` and `docker-compose.yml` orchestrating MongoDB 7.0 and Redis 7.0.
- **Automated CI/CD**: GitHub Actions pipeline enforcing clean installs, Prettier formatting checks, TypeScript static type checks, 70%+ test coverage gates, production builds, and dependency vulnerability audits.
- **Enterprise Documentation**: Comprehensive `README.md`, `CONTRIBUTING.md`, and versioned `CHANGELOG.md`.

### Security

- Integrated `helmet` security headers, strict CORS whitelist configuration, and rate limiting.
- 100% boundary input validation using Zod schemas on all routes.
- Centralized `AppError` exception hierarchy suppressing database error leaks in production.
- Automated secret redaction in structured logging.
