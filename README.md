# ShopNex API — Enterprise E-Commerce Platform Backend

[![CI Pipeline](https://github.com/shopnex/shopnex-api/actions/workflows/ci.yml/badge.svg)](https://github.com/shopnex/shopnex-api/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-24.x-green.svg)](https://nodejs.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7.0-brightgreen.svg)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-7.0-red.svg)](https://redis.io/)
[![OpenAPI 3.0](https://img.shields.io/badge/OpenAPI-3.0-orange.svg)](/api/docs)

---

## 📖 Overview

**ShopNex API** provides product, cart, order, inventory, and payment APIs for online stores. Built with **Node.js, Express, TypeScript, MongoDB (Mongoose), and Redis**, it implements strict Layered Clean Architecture, dependency injection via TSyringe, end-to-end Zod boundary validation, JWT access/refresh token rotation, role-based access control (RBAC), multi-tier Redis caching, automated email notifications, and Stripe payment lifecycle processing.

The setup instructions below cover installing dependencies, running tests, and starting the API.

---

## 🏛️ System Architecture

ShopNex API strictly decouples transport, application orchestration, domain entities, data access repositories, and shared cross-cutting concerns into 5 distinct layers:

```
                    ┌─────────────────────────┐
                    │      Client Request     │
                    └────────────┬────────────┘
                                 │
                     [Helmet, CORS, RateLimit]
                     [Request ID, Morgan/Pino]
                                 │
                    ┌────────────▼────────────┐
                    │  Presentation (Routes)  │
                    └────────────┬────────────┘
                                 │
                   [Zod DTO Validation Schema]
                   [JWT Auth / RBAC Guards   ]
                                 │
                    ┌────────────▼────────────┐
                    │ Presentation Controller │  (< 200 LOC)
                    └────────────┬────────────┘
                                 │
                    ┌────────────▼────────────┐
                    │  Application (Services) │  (Pure Orchestration Logic)
                    └───────┬───────────┬─────┘
                            │           │
              ┌─────────────▼──┐     ┌──▼─────────────┐
              │ Infrastructure │     │ Infrastructure │
              │  (Redis Cache) │     │ (Repositories) │
              └────────────────┘     └──┬─────────────┘
                                        │
                             ┌──────────▼──────────┐
                             │  MongoDB Database   │
                             └─────────────────────┘
```

### Layer Breakdown

1. **`domain/` (Core Enterprise Domain)**
   - Contains enterprise business models, core entities (`User`, `Product`, `Order`, `Category`, `Cart`, `Coupon`), domain events, and state enums (`OrderStatus`, `PaymentStatus`, `UserRole`, `ProductStatus`).
   - 100% pure TypeScript: zero dependencies on Express, databases, ORMs, or third-party SDKs.

2. **`application/` (Application Use Cases)**
   - Houses domain application services (`AuthService`, `ProductService`, `OrderService`, `PaymentService`, `CartService`, `CouponService`, `ReviewService`, `CategoryService`, `AnalyticsService`, `WishlistService`).
   - Defines strongly typed data transfer objects (DTOs) and repository interface contracts (`IUserRepository`, `IProductRepository`, `IOrderRepository`, `ICacheService`).
   - Completely isolated from HTTP transport and mockable for high-speed unit testing.

3. **`infrastructure/` (External Adapters & Data Access)**
   - Implements data access repositories using Mongoose models (`UserRepository`, `ProductRepository`, etc.).
   - Provides cache management via `RedisCacheService` with automatic TTL invalidation.
   - Integrates third-party service providers: Stripe SDK for payments/refunds, Nodemailer for transactional email templates, and Cloudinary for media uploads.

4. **`presentation/` (HTTP Delivery Layer)**
   - Express routers, versioned API routes (`/api/v1/*`), and thin controllers (< 200 LOC).
   - Middleware bindings for authentication, role permissions (`RBAC`), rate limiting, request correlation IDs, parameter sanitization, and Zod input validation schemas.

5. **`shared/` (Cross-Cutting Utilities)**
   - Centralized `AppError` exception hierarchy with operational error mapping and HTTP status codes.
   - Global error handler preventing production stack trace leaks.
   - Structured JSON logging with automated redaction of sensitive credentials.

---

## 🛠️ Setup

### Prerequisites

- **Node.js**: `v24.x` or later
- **npm**: `v10.x` or later
- **MongoDB**: `v7.0` replica set for order transactions (Compose initializes a local replica set)
- **Redis**: `v7.0` (local or Docker container)

### Installation Steps

1. **Clone the repository**:

   ```bash
   git clone https://github.com/shopnex/shopnex-api.git
   cd shopnex-api
   ```

2. **Clean Dependency Installation** (Deterministic via committed `package-lock.json`):

   ```bash
   npm ci
   ```

3. **Configure Environment Variables**:

   ```bash
   cp .env.example .env
   ```

4. **Connect the backing services**

   Start Redis and a MongoDB replica set, or use their hosted equivalents. Set `MONGODB_URI`, `REDIS_HOST`, and a unique `JWT_SECRET` in `.env`. For a self-contained local environment, use the Docker Compose setup below.

5. **Seed Initial Database Records (Optional)**:
   ```bash
   npm run seed
   ```

---

## ▶️ Run

### Development Mode

Boot the API with automatic hot module reload using `tsx watch`:

```bash
npm run dev
```

### Production Build & Execution

Compile the TypeScript source to `./dist` and start the API:

```bash
npm run build
npm start
```

The API server will listen on `http://localhost:3000`. Interactive OpenAPI 3.0 documentation is served at `http://localhost:3000/api/docs`. Run `npm run docs:generate` to refresh the checked-in JSON and YAML specifications.

---

## 🧪 Test

Most tests run locally with mocks and need no cloud credentials. The MongoDB integration suites run when `SHOPNEX_TEST_MONGODB_URI` points to a live test server. Each creates and drops its own database. The cart and order suite also needs transactions, so it runs only when the URI names a replica set (`?replicaSet=rs0`).

```bash
# Run the full automated test suite
npm test

# Run tests in interactive watch mode
npm run test:watch

# Enforce automated coverage gate (70%+ threshold for statements, branches, functions, lines)
npm run test:coverage
```

In the December 17, 2026 coverage run, Jest executed **7,634 of the 8,218 source lines it measured (92.89%)**. The other 584 lines were unexercised. Branch coverage was **79.31%**, meaning that tests took 874 of the 1,102 measured branches. Coverage shows which code ran. A checkout test can execute the successful-payment path while leaving the payment-failure path untested.

The run took about **9 minutes 4 seconds** on the local Windows machine. Two readiness tests failed because of a test fixture, and three MongoDB tests were skipped because the run had no live test database. See the [coverage snapshot and test details](docs/due-diligence/build-report.md#december-2026-coverage-snapshot).

### Code Style & Type Safety

```bash
# Analyze source code with ESLint (0 warnings allowed)
npm run lint

# Check Prettier code formatting compliance
npm run format:check

# Validate TypeScript types statically without emitting files
npm run typecheck

# Audit dependencies for high/critical security advisories
npm run audit:deps
```

---

## 🐳 Docker & One-Command Local Setup

Install Docker with Compose v2, copy `.env.example` to `.env`, and set `JWT_SECRET` to a unique random value of at least 32 characters (for example `openssl rand -base64 48`). Start the local stack with:

```bash
docker compose up --build
```

Services exposed:

- **API Server**: `http://localhost:3000`
- **Swagger Docs**: `http://localhost:3000/api/docs`
  MongoDB and Redis are reachable within the Compose network.

Run `docker compose down` to stop the stack and preserve local data.

---

## Retrying Stripe refunds

For `POST /api/v1/payments/:id/refund`, supply a unique `Idempotency-Key` for each refund and reuse it with the same amount when retrying. A retry can report the payment's updated status or remaining balance. Check the payment record before initiating another refund.

## Payment reconciliation

Set `PAYMENT_RECONCILIATION_INTERVAL_MINUTES` to compare payments and orders with Stripe regularly, for example to find a payment whose webhook never arrived. It is off by default and only reports: it never changes an order or moves money. Admins read the open mismatches at `GET /api/v1/payment-reconciliation` and compare a period of up to 7 days with `POST /api/v1/payment-reconciliation/runs`.

[Checkout under failure](docs/checkout-under-failure.md) explains what can go wrong during checkout, how each case is handled, and how to replay the simulation that tests it.

## Cash on delivery

Set the order's `paymentMethod` to `cod` at checkout. The order starts with payment pending and requires no Stripe session. Once the shipment arrives and payment has been collected, an admin records delivery through `PATCH /api/v1/orders/:id/status`. Recording delivery marks the COD payment as paid.

## Product CSV export

Admins can download catalog rows from `GET /api/v1/products/export.csv`. The endpoint accepts the catalog filters, returns up to 100 products per page, and includes an `X-Total-Pages` header. Pass `page` to download later pages.

## Unpaid orders

Placing an order reserves its stock. Set `UNPAID_ORDER_TTL_MINUTES` to cancel Stripe orders that stay unpaid for that long and return their stock to sale. It is off by default. When it is turned on, existing unpaid orders older than the limit are cancelled too.

## Order tracking

Customers can look up their own order's shipping status, tracking number, and status history at `GET /api/v1/orders/:id/tracking`. Admins can update the tracking number through the order status endpoint.

## Order receipts

Customers and admins can open a printable receipt for a paid order at `GET /api/v1/orders/:id/receipt`. The response is HTML and can be saved as PDF from the browser print dialog.

## Staff audit trail

Every successful change an admin makes (any POST, PUT, PATCH or DELETE that returns below 400) is written to an append-only audit log: who did it, the route pattern, the record id, the status code, the request id, IP, browser, and the request body with passwords, tokens and card fields removed. Entries cannot be edited and are deleted after `AUDIT_RETENTION_DAYS` (365 by default).

Admins search the trail at `GET /api/v1/audit-logs`, filtering by `actorId`, `resourceType`, `resourceId`, `action`, `from` and `to`.

## Returns and refunds

Customers can return items from a delivered order within 30 days. Each line's refund is its price times the quantity, minus its share of any order discount, so a return never refunds more than was paid.

1. The customer sends `POST /api/v1/returns/orders/:orderId` with the items, a reason (`DAMAGED`, `WRONG_ITEM`, `NOT_AS_DESCRIBED`, `NO_LONGER_NEEDED`, `OTHER`) and an optional note. They can follow it at `GET /api/v1/returns` and cancel it while it is still requested.
2. An admin approves (`POST /api/v1/returns/:id/approve`) or rejects it with a reason (`/reject`).
3. When the parcel arrives, the admin records it with `/receive`. `restock` (default `true`) puts the items back in stock.
4. `/refund` pays the customer back. Card orders are refunded through Stripe with an idempotency key, so a retry never refunds twice. Cash-on-delivery refunds need a `reference` for the cash paid out.

Every step emails the customer. Admins list all returns at `GET /api/v1/returns/admin/all?status=...`.

## Signed-in devices

Every sign-in creates a device session. Access and refresh tokens carry the session id, and each refresh token works once: refreshing swaps it for a new one. If an already-used refresh token comes back, it was copied, so every session of that account is signed out.

- `GET /api/v1/auth/sessions` lists the account's devices (browser, IP, last used) and marks the current one.
- `DELETE /api/v1/auth/sessions/:id` signs one device out. `POST /api/v1/auth/logout` signs out the current device; `POST /api/v1/auth/logout-all` signs out all of them.
- Changing the password signs out every other device; a password reset signs out all of them.
- Signing a device out also stops its access token at once. Every request checks the session, which costs one indexed read.
- Refresh tokens issued before this change are accepted once and moved onto a session, so nobody is signed out by the upgrade.

## Email verification

New accounts get a confirmation link by email. The link holds a random token that is valid for 24 hours; only its SHA-256 hash is stored. The token is created while the email is sent, so the job queue never holds it. The welcome email goes out once the address is confirmed.

- `POST /api/v1/auth/verify-email` with `{ "token": "..." }` confirms the address.
- `POST /api/v1/auth/resend-verification` (signed in) sends a new link and cancels the old one.
- Set `REQUIRE_VERIFIED_EMAIL=true` to block orders and checkout sessions from unconfirmed accounts with `403 EMAIL_NOT_VERIFIED`. It is off by default so existing accounts keep working.

## Background jobs and email delivery

Welcome, order confirmation, order status and password reset emails are not sent inside the request. The API saves a job in MongoDB in the same transaction as the change, and a worker sends it. A failed send is retried with exponential backoff (5 attempts, 3 for password resets). A job that keeps failing is marked dead and kept for inspection.

- Every API instance runs a worker unless `JOB_WORKER_ENABLED=false`. Several workers can run at once; each job is claimed by one of them.
- Admins can see queue counts at `GET /api/v1/jobs/stats`, list dead jobs at `GET /api/v1/jobs/dead`, and run a dead job again with `POST /api/v1/jobs/:id/retry`.
- Completed jobs have their payload cleared at once and are deleted after 7 days.

## Performance and metrics

[docs/PERFORMANCE.md](docs/PERFORMANCE.md) has the load test, its results on 50,000 products and 100,000 orders, the known limits, and the Prometheus metrics with suggested alerts. Set `METRICS_TOKEN` to turn on `GET /metrics`.

## Try the API in Postman

To load sample products into your local Compose database, run:

```bash
docker compose run --rm -e NODE_ENV=development api node dist/infrastructure/database/seeds/seed.js
```

Import the [ShopNex collection](docs/api/ShopNex.postman_collection.json) and set a demo email and password in its variables. Register or log in to save the access token. Copy a product ID from **Browse products** and set the variant ID if the product has variants. For products without variants, omit the variant field in the cart request. For the checkout step, set `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in `.env` and recreate the API container. Send signed Stripe test events to `/api/v1/payments/webhook`.

## ⚙️ Environment Variables Matrix

| Variable                   | Description                                                         | Default / Example                   | Required |
| -------------------------- | ------------------------------------------------------------------- | ----------------------------------- | :------: |
| `NODE_ENV`                 | Runtime environment (`development`, `test`, `production`)           | `development`                       |   Yes    |
| `PORT`                     | HTTP port on which the server binds                                 | `3000`                              |   Yes    |
| `HOST`                     | Interface IP binding                                                | `0.0.0.0`                           |    No    |
| `MONGODB_URI`              | Connection URI for MongoDB cluster or replica set                   | `mongodb://localhost:27017/shopnex` |   Yes    |
| `MONGODB_MAX_POOL_SIZE`    | MongoDB connections each instance may open                          | `10`                                |    No    |
| `REDIS_HOST`               | Redis host for the cache and shared rate limits. `localhost` = none | `localhost`                         |   Yes    |
| `REDIS_PORT`               | Port of the Redis caching instance                                  | `6379`                              |   Yes    |
| `REDIS_PASSWORD`           | Password for Redis authentication (optional)                        | `""`                                |    No    |
| `REDIS_TLS`                | Connect to Redis over TLS (managed Redis endpoints)                 | `false`                             |    No    |
| `JWT_SECRET`               | Key that signs tokens; at least 32 characters                       | `secret-key-32chars`                |   Yes    |
| `JWT_ACCESS_EXPIRY`        | Lifetime of short-lived access JWT tokens                           | `15m`                               |   Yes    |
| `JWT_REFRESH_EXPIRY`       | Lifetime of long-lived refresh JWT tokens                           | `7d`                                |   Yes    |
| `FRONTEND_URL`             | Storefront URL for links in emails and after checkout               | `https://shopnex.store`             |    No    |
| `SMTP_HOST`                | Hostname of the SMTP mail relay server                              | `smtp.mailtrap.io`                  |   Yes    |
| `SMTP_PORT`                | Port of the SMTP mail relay server                                  | `587`                               |   Yes    |
| `SMTP_SECURE`              | Enable TLS/SSL connection for SMTP email delivery                   | `false`                             |    No    |
| `SMTP_USER`                | Username credential for SMTP authentication                         | `your-smtp-user`                    |    No    |
| `SMTP_PASS`                | Password credential for SMTP authentication                         | `your-smtp-password`                |    No    |
| `EMAIL_FROM`               | Outgoing sender email address in email headers                      | `noreply@shopnex.com`               |   Yes    |
| `STRIPE_SECRET_KEY`        | Stripe secret API key for checkout and charges                      | `sk_test_...`                       |   Yes    |
| `STRIPE_WEBHOOK_SECRET`    | Stripe signature secret for webhook verification                    | `whsec_...`                         |   Yes    |
| `CLOUDINARY_CLOUD_NAME`    | Cloudinary account cloud name for image uploads                     | `your-cloud-name`                   |    No    |
| `CLOUDINARY_API_KEY`       | Cloudinary API access key                                           | `your-api-key`                      |    No    |
| `CLOUDINARY_API_SECRET`    | Cloudinary API secret                                               | `your-api-secret`                   |    No    |
| `CORS_ORIGIN`              | Allowed CORS origin headers                                         | `http://localhost:3000`             |    No    |
| `RATE_LIMIT_WINDOW_MS`     | Sliding rate limit window duration in milliseconds                  | `900000`                            |    No    |
| `RATE_LIMIT_MAX_REQUESTS`  | Maximum requests per window duration per IP                         | `100`                               |    No    |
| `UNPAID_ORDER_TTL_MINUTES` | Minutes before an unpaid Stripe order is cancelled; `0` disables it | `0`                                 |    No    |
| `PAYMENT_RECONCILIATION_INTERVAL_MINUTES` | Minutes between comparisons of payments with Stripe; `0` disables them | `0` | No |
| `PAYMENT_RECONCILIATION_LOOKBACK_HOURS` | Hours that each comparison looks back | `72` | No |
| `METRICS_TOKEN`            | Turns on `/metrics` for Prometheus; 16+ characters                  | `""`                                |    No    |
| `LOG_LEVEL`                | Pino structured logger verbosity (`debug`, `info`, `warn`, `error`) | `info`                              |    No    |
| `REQUIRE_VERIFIED_EMAIL`   | Block checkout until the customer confirms their email              | `false`                             |    No    |
| `AUDIT_RETENTION_DAYS`     | Days to keep staff audit log entries                                | `365`                               |    No    |
| `JOB_WORKER_ENABLED`       | Run the background job worker in this instance                      | `true`                              |    No    |
| `JOB_POLL_INTERVAL_MS`     | How often an idle worker checks for due jobs                        | `1000`                              |    No    |
| `JOB_CONCURRENCY`          | Jobs one worker runs in parallel                                    | `4`                                 |    No    |

---

## 📜 Available Scripts

| Command                 | Purpose                                                          |
| ----------------------- | ---------------------------------------------------------------- |
| `npm run dev`           | Boots development server with hot module reloading (`tsx watch`) |
| `npm run build`         | Compiles TypeScript source to `./dist` with zero errors          |
| `npm start`             | Runs the compiled production server (`node dist/server.js`)      |
| `npm test`              | Runs the entire self-contained Jest test suite                   |
| `npm run test:watch`    | Runs test runner in interactive watch mode                       |
| `npm run test:coverage` | Enforces the 70%+ branch, line, and function coverage gate       |
| `npm run lint`          | Analyzes code for ESLint rule violations (0 warnings allowed)    |
| `npm run lint:fix`      | Automatically corrects fixable linting issues                    |
| `npm run format`        | Enforces Prettier code styling across all TypeScript files       |
| `npm run format:check`  | Verifies code formatting compliance in CI                        |
| `npm run typecheck`     | Validates TypeScript types statically with `tsc --noEmit`        |
| `npm run audit:deps`    | Performs high-severity vulnerability audit on dependencies       |
| `npm run seed`          | Seeds database with initial categories, products, and users      |
| `npm run simulate:checkout` | Simulates many orders with failures and checks every one (`--help` lists the options) |
| `npm run loadtest`      | Measures the API under load ([guide](docs/PERFORMANCE.md))       |

---

## 📚 API Endpoints & Modules

Interactive Swagger documentation is mounted at `/api/docs` and exported in OpenAPI 3.0 format at `docs/openapi.yaml`.

### Core Routes:

- **Authentication**: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/refresh`, `GET /api/v1/auth/me`, `POST /api/v1/auth/verify-email`, `POST /api/v1/auth/resend-verification`, `GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/:id`, `POST /api/v1/auth/logout-all`
- **Users**: `GET /api/v1/users`, `GET /api/v1/users/:id`, `PATCH /api/v1/users/:id`, `DELETE /api/v1/users/:id`
- **Products**: `GET /api/v1/products`, `POST /api/v1/products`, `GET /api/v1/products/:id`, `PATCH /api/v1/products/:id`, `DELETE /api/v1/products/:id`
- **Categories**: `GET /api/v1/categories`, `POST /api/v1/categories`, `GET /api/v1/categories/:id`, `GET /api/v1/categories/tree`
- **Cart**: `GET /api/v1/cart`, `POST /api/v1/cart/items`, `DELETE /api/v1/cart/items/:id`, `DELETE /api/v1/cart`
- **Orders**: `POST /api/v1/orders`, `GET /api/v1/orders`, `GET /api/v1/orders/:id`, `PATCH /api/v1/orders/:id/status`
- **Coupons**: `POST /api/v1/coupons`, `GET /api/v1/coupons`, `POST /api/v1/coupons/apply`
- **Payments**: `POST /api/v1/payments/intent`, `POST /api/v1/payments/webhook`, `POST /api/v1/payments/refund`
- **Reviews**: `POST /api/v1/reviews`, `GET /api/v1/reviews/product/:productId`, `PATCH /api/v1/reviews/:id/moderate`
- **Wishlist**: `GET /api/v1/wishlist`, `POST /api/v1/wishlist/items`, `DELETE /api/v1/wishlist/items/:id`
- **Inventory**: `GET /api/v1/inventory`, `GET /api/v1/inventory/low-stock`, `PATCH /api/v1/inventory/:id`, `POST /api/v1/inventory/bulk-update`
- **Analytics**: `GET /api/v1/analytics/dashboard`, `GET /api/v1/analytics/revenue`, `GET /api/v1/analytics/orders`
- **File Uploads** (admins): `POST /api/v1/uploads/image?folder=products` (or `categories`)
- **Email Notifications**: `POST /api/v1/emails/send`
- **Cache Management**: `GET /api/v1/cache/stats`, `DELETE /api/v1/cache/flush`
- **Returns**: `POST /api/v1/returns/orders/:orderId`, `GET /api/v1/returns`, `GET /api/v1/returns/:id`, `POST /api/v1/returns/:id/cancel`, admin `approve`, `reject`, `receive`, `refund`, `GET /api/v1/returns/admin/all`
- **Payment Reconciliation (admin)**: `GET /api/v1/payment-reconciliation`, `POST /api/v1/payment-reconciliation/runs`
- **Audit Log (admin)**: `GET /api/v1/audit-logs`
- **Background Jobs (admin)**: `GET /api/v1/jobs/stats`, `GET /api/v1/jobs/dead`, `POST /api/v1/jobs/:id/retry`
- **Health**: `GET /api/v1/health`, `GET /ready`

---

## 🛡️ Security & Enterprise Standards

See [SECURITY.md](SECURITY.md) for the threat model, the tests behind each protection, known limits and how to report a problem.

1. **Zero Hardcoded Secrets**: Strictly verified; all credentials injected dynamically via environment variables.
2. **Strict Boundary Validation**: 100% of routes strictly validated using Zod schemas before hitting controllers.
3. **Structured JSON Logging**: Pino logger automatically attaches timestamps, request IDs, and context while redacting secrets.
4. **Clean Layered Architecture**: Strict separation of concerns (domain, application, infrastructure, presentation, shared).
5. **LOC Rule Enforced**: Controllers strictly capped under 200 LOC, routes under 100 LOC, and all source files under 300 LOC.
6. **Code + Test Pairing Mandate**: Every feature and fix committed together with its automated test suite.

## Source archive

Run `git archive --format=zip --output=shopnex-api.zip HEAD` to export the committed source without internal review reports. Before distributing it to customers, include the project license and any applicable third-party notices.
