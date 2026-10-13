# ShopNex API — Defensive Security Audit

**Date:** 2026-09-01
**Auditor:** security-auditor (read-only, defensive assessment)
**Commit:** `3eb0c71` (branch `main`, clean tree)
**Scope:** Full repository — source, git history, dependencies, config. No source files were modified.

---

## 1. Risk summary

| Severity | Count |
|----------|-------|
| Critical | 3 |
| High | 2 |
| Medium | 7 |
| Low | 8 |

### Go / No-Go for sale

**NO-GO.** The API currently allows (a) any anonymous caller to mark any order as paid, and
(b) any self-registered customer to become `super_admin`. Both are single-request attacks with
no special tooling. These are not deep architectural problems — each fix is small and localized —
but the repository must not be listed or handed to a buyer's security team until the 3 Critical and
2 High findings are remediated and covered by regression tests.

### Secrets exposure

**No live secret was found in the working tree or in git history.**

- `.env` is correctly git-ignored and has never been committed (`git log --all --diff-filter=A -- '*.env'` is empty).
- Only `.env.example` is tracked; it contains placeholders only (`your-super-secret-jwt-key-change-this`, `sk_test_your-stripe-secret-key`, etc.).
- `git log -p -S` sweeps for `sk_live_`, `sk_test_`, `JWT_SECRET`, `MONGO`, `REDIS`, `CLOUDINARY`, `SMTP`, `AKIA`, `mongodb+srv://` returned only documentation, CI, docker-compose and test placeholder strings — no real credentials.
- **Low-severity hygiene issue only:** hardcoded *development* JWT secrets are committed in `docker-compose.yml:48` (`super-secret-jwt-key-for-local-docker-development-32chars`) and `.github/workflows/ci.yml:69` (`super-secret-ci-testing-jwt-key-32chars`). Not real secrets, but a buyer copying `docker-compose.yml` to production would inherit a known key. See L6.
- Seed data (`src/infrastructure/database/seeds/seedData.ts`) uses fictional users (`admin@shopnex.com`, `customer@shopnex.com`) and fictional street addresses — no real PII. Seed passwords are strong literals and only used by the local seeder.

### `npm audit` raw summary

```
npm audit --audit-level=high   ->  found 0 vulnerabilities   (exit 0)

npm audit (full):
  info: 0   low: 0   moderate: 0   high: 0   critical: 0   total: 0
  dependencies scanned: 625
```

Dependency posture is clean. `.github/dependabot.yml` is configured for the `npm` ecosystem
(weekly). Minor gap: no `github-actions` ecosystem entry despite the repo using GitHub Actions
(see L7-related note). `express-mongo-sanitize@2.2.0` is installed but **never imported** (see M1);
`cors` is pinned to a non-existent published version `^2.8.6` in `package.json` (latest real is
2.8.5) — cosmetic, npm resolved it, but worth correcting.

---

## 2. Findings

Ranked by exploitability × impact.

---

### C1 — Stripe webhook has no signature verification (payment fraud)

- **Severity:** Critical
- **Location:** `src/presentation/routes/v1/payment.routes.ts:20-23`, `src/presentation/controllers/PaymentController.ts:17-20`, `src/application/services/PaymentService.ts:89-173`, `src/infrastructure/payment/StripeProvider.ts:84-86`
- **Description:** `POST /api/v1/payments/webhook` is registered with no authentication and no
  Stripe signature check. The controller passes `req.body` (already JSON-parsed by the global
  `express.json()` in `src/app.ts:70`) straight into `PaymentService.handleWebhook(event)`, which
  trusts `event.type` and `event.data.object` as a genuine Stripe event. `StripeProvider.constructWebhookEvent()`
  (which would call `stripe.webhooks.constructEvent` with the raw body and `STRIPE_WEBHOOK_SECRET`)
  **exists but is never called anywhere** in the codebase. There is also no `express.raw()` body
  capture for this route, so even if verification were added it would fail against the re-serialized body.
- **Impact:** An anonymous attacker can POST a forged `checkout.session.completed` (or
  `payment_intent.succeeded`) event referencing any `orderId` / session id and the service will set
  the payment to `PAID` and the order to `PROCESSING` without any money changing hands. A forged
  `charge.refunded` marks orders `REFUNDED`. Direct, unbounded financial loss and order-fulfilment fraud.
- **Remediation:**
  1. Mount a raw body parser for this one route only: `paymentRouter.post('/webhook', express.raw({ type: 'application/json' }), ...)` registered *before* the global `express.json()` sees it (or exclude the path from `express.json`).
  2. In the handler, read the `stripe-signature` header and call `stripeProvider.constructWebhookEvent(req.body, signature)`; reject with 400 on `Stripe.errors.StripeSignatureVerificationError`.
  3. Make `STRIPE_WEBHOOK_SECRET` a **required** env var in `src/config/env.ts` (currently `z.string().default('')`) and fail startup in production if empty.
  4. Add idempotency: dedupe on `event.id` so a replayed valid event cannot be processed twice.
- **Suggested owner:** Backend/API engineer; regression test by `test-coverage-engineer`.

---

### C2 — Mass-assignment privilege escalation via `PATCH /users/me` (validate middleware discards the sanitized payload)

- **Severity:** Critical
- **Location:** `src/presentation/middleware/validate.middleware.ts:9-30`, `src/presentation/controllers/UserController.ts:23-27`, `src/application/services/UserService.ts:27-33`, `src/infrastructure/database/repositories/UserRepository.ts:89-96`
- **Description:** `validate()` calls `schema.parseAsync({ body, query, params })` but **throws away the
  parsed/stripped result** — it never assigns it back to `req.body`/`req.query`/`req.params`. Zod's
  key-stripping therefore has no effect at runtime: whatever extra keys the client sends survive
  into the controller. `UserController.updateMe` then passes the **raw** `req.body` to
  `UserService.updateProfile`, which passes it to `UserRepository.update`, which does
  `Object.assign(user, data); await user.save()`. The Mongoose `role` field accepts any
  `UserRole` enum value.
- **Impact:** Any authenticated customer can send
  `PATCH /api/v1/users/me` with `{ "firstName": "x", "role": "super_admin" }` and be persisted as
  `super_admin` — full control of catalog, coupons, orders, refunds, user management and analytics.
  The same class of bug lets a customer set `isActive`, `isEmailVerified`, `email`, or
  `passwordResetToken` on their own record, and reaches every `Object.assign` / `Model.create`
  repository path in the codebase (addresses, products, coupons, etc.).
- **Remediation:**
  1. Fix the root cause: have `validate()` write the parsed result back — `req.body = parsed.body` (and query/params where the Express version allows), so only whitelisted keys reach controllers.
  2. Make every Zod object schema `.strict()` so unexpected keys are rejected, not silently ignored.
  3. Defence in depth: in repositories, replace `Object.assign(doc, data)` with explicit field allow-lists (as `ProductRepository.update` already does), and never let `role` / `isActive` / `isEmailVerified` be set from a self-service endpoint.
- **Suggested owner:** Backend/API engineer (middleware + repositories); `architecture-auditor` to sweep for other `Object.assign(doc, req.*)` sites; `test-coverage-engineer` for regression tests.

---

### C3 — Self-service admin registration (`role` accepted in the register payload)

- **Severity:** Critical
- **Location:** `src/presentation/validators/auth.validator.ts:21` (`role: z.nativeEnum(UserRole).optional()`), `src/application/services/AuthService.ts:82-88` (`role: dto.role || UserRole.CUSTOMER`), `src/infrastructure/database/repositories/UserRepository.ts:84-87`
- **Description:** The public `POST /api/v1/auth/register` schema explicitly permits a `role`
  field, and `AuthService.register` forwards it into `UserModel.create`. No check constrains it to
  `CUSTOMER`.
- **Impact:** `POST /api/v1/auth/register` with
  `{ "email": "...", "password": "Aa1aaaaa", "firstName": "a", "lastName": "b", "role": "super_admin" }`
  creates a brand-new super-admin account for an anonymous attacker. Complete platform takeover.
- **Remediation:** Remove `role` from `registerSchema` entirely. Hard-code `role: UserRole.CUSTOMER`
  in `AuthService.register` (ignore any client value). Role changes must only be possible through the
  existing admin-guarded `PATCH /users/:id/role` route.
- **Suggested owner:** Backend/API engineer; `test-coverage-engineer` for a "cannot self-assign role" test.

---

### H1 — `NODE_ENV` defaults to `development`; non-production mode leaks reset tokens and stack traces

- **Severity:** High
- **Location:** `src/config/env.ts:13` (`NODE_ENV ... .default('development')`), `src/application/services/AuthService.ts:198-202`, `src/shared/errors/errorHandler.ts:66-77`
- **Description:** `forgotPassword` returns the actual password-reset token in the HTTP response
  body whenever `env.NODE_ENV !== 'production'` (`...(env.NODE_ENV !== 'production' && { resetToken })`).
  That condition is true for `development` (the default), `staging`, and `test`. The global error
  handler likewise returns `error.message` and internal detail to the client for any non-production value.
- **Impact:** If the service is ever deployed without `NODE_ENV` explicitly set to `production`
  (easy to miss — the schema silently defaults it), then:
  (1) anyone can call `POST /api/v1/auth/forgot-password` with a victim's email and receive a valid
  reset token in the response → **full account takeover**;
  (2) 500 responses disclose stack traces, file paths and dependency internals.
- **Remediation:**
  1. Remove the `resetToken` from the `forgotPassword` response unconditionally; expose it (if at all) only through a test-only hook gated on `NODE_ENV === 'test'`.
  2. Make `NODE_ENV` a required env var with no default, or default it to `production`.
  3. In `errorHandler`, gate verbose messages on `NODE_ENV === 'development'` only (allow-list), not `!== 'production'` (deny-list).
- **Suggested owner:** Backend/API engineer; `build-deploy-verifier` to enforce `NODE_ENV` in deploy docs / compose.

---

### H2 — JWT token-type confusion + unpinned algorithm

- **Severity:** High
- **Location:** `src/presentation/middleware/auth.middleware.ts:26`, `src/application/services/AuthService.ts:34-54, 149`
- **Description:**
  - Access and refresh tokens are both signed with the **same** `JWT_SECRET` and carry no
    distinguishing claim (`typ`, `aud`, or `iss`). The access token payload is `{ id, email, role }`;
    the refresh token is `{ id }`. `authenticate()` does a bare
    `jwt.verify(token, env.JWT_SECRET)` with no `algorithms` option and no claim check, so a
    **refresh token is accepted as a Bearer access token** on every `authenticate`-only route
    (cart, orders, `PATCH /users/me`, change-password, checkout). Because refresh tokens live 7 days
    vs 15 minutes for access tokens, a leaked/stolen refresh token grants a week of authenticated
    API access (and, combined with C2, admin escalation).
  - `algorithms` is not pinned on `verify`. jsonwebtoken v9 mitigates `alg:none` when a string
    secret is supplied, but pinning is still required defensive practice and prevents regressions
    if an asymmetric key is ever introduced.
- **Impact:** Expanded blast radius for any refresh-token disclosure; weakened token hygiene.
- **Remediation:**
  1. Add `{ algorithms: ['HS256'] }` to every `jwt.verify` call.
  2. Add `typ: 'access'` / `typ: 'refresh'` (or distinct `aud`) claims at sign time and assert the expected value in `authenticate()` and in `refreshToken()`.
  3. Prefer separate secrets for the two token classes.
  4. Consider storing a hash of the refresh token server-side (already partially done — `user.refreshToken` is compared) and add `iat`/rotation-family tracking to detect replay of a rotated token.
- **Suggested owner:** Backend/API engineer.

---

### M1 — `express-mongo-sanitize` unused; custom sanitizer does not cover `req.query`

- **Severity:** Medium
- **Location:** `src/presentation/middleware/sanitize.middleware.ts:32-40`, `src/app.ts:72` (only `sanitizeMiddleware` is mounted), `package.json` (`express-mongo-sanitize` dependency never imported)
- **Description:** The checklist expects `express-mongo-sanitize` **plus** the custom sanitizer to
  cover body, params **and** query. In practice only `sanitizeMiddleware` runs, and it only walks
  `req.body` and `req.params` — `req.query` is untouched (Express 5 makes `req.query` a getter, so
  the middleware skips it). `express-mongo-sanitize` is installed but never wired in. Today most
  list endpoints are incidentally protected because their Zod schemas type query fields as
  `z.string()` (an injected `?field[$ne]=` becomes an object and fails validation). This is fragile:
  any future query-consuming route without a strict string schema — or any route that reads
  `req.query` before/around validation — is exposed to Mongo operator injection.
- **Impact:** Latent NoSQL injection (auth bypass, data exfiltration, DoS) on query parameters.
- **Remediation:** Either wire a query-safe sanitizer that rebuilds `req.query` (Express 5 pattern:
  `Object.defineProperty(req, 'query', { value: sanitized })`), or use a maintained equivalent
  (`@exortek/express-mongo-sanitize` / `mongo-sanitize` applied to a cloned query). Also apply the
  sanitizer output back onto the request, and make all query schemas `.strict()`. Remove the unused
  `express-mongo-sanitize` dependency if not adopted.
- **Suggested owner:** Backend/API engineer.

---

### M2 — Regex injection / ReDoS via `search` parameter

- **Severity:** Medium
- **Location:** `src/infrastructure/database/repositories/ProductRepository.ts:122`, `CategoryRepository.ts:66`, `UserRepository.ts:69`, `CouponRepository.ts:70`
- **Description:** Each `search` value is passed directly into `new RegExp(userInput, 'i')` and used
  as a MongoDB query. Product and Category search are **unauthenticated** public endpoints
  (`GET /api/v1/products`, `GET /api/v1/categories`). A crafted pattern such as a catastrophic-
  backtracking expression causes CPU exhaustion; anchored/alternation patterns can also be used to
  probe field contents.
- **Impact:** Remote denial of service (single slow request can pin a worker), and limited data
  inference on indexed string fields.
- **Remediation:** Escape user input before building the RegExp (`escapeStringRegexp`), or switch to
  a MongoDB text index (`$text`) / Atlas Search. Cap `search` length (e.g. 64 chars) in the Zod schema.
- **Suggested owner:** Backend/API engineer.

---

### M3 — Inventory oversell: non-atomic check-then-set stock updates, no transaction

- **Severity:** Medium
- **Location:** `src/application/services/OrderService.ts:56-133, 205-220, 272-284`, `src/infrastructure/database/repositories/ProductRepository.ts:205-234` (`updateStock` writes an absolute value)
- **Description:** Order creation reads `product.stock`, checks `stock >= quantity`, then writes
  `newStock = product.stock - quantity` as an absolute `$set`. There is no transaction and no atomic
  `$inc` with a conditional filter. Concurrent orders for the same product each read the same
  starting stock and both succeed (lost update / TOCTOU). Cancel and admin status-change paths
  restore stock the same non-atomic way. Coupon `usedCount` is incremented outside any transaction
  and before the order is persisted.
- **Impact:** Overselling limited inventory; inconsistent stock counts; coupon usage counter drift.
- **Remediation:** Use a conditional atomic decrement —
  `ProductModel.updateOne({ _id, stock: { $gte: qty } }, { $inc: { stock: -qty } })` — and treat
  `matchedCount === 0` as "insufficient stock". Wrap multi-document order creation (stock, coupon,
  order, cart clear) in a Mongo session/transaction. Increment coupon usage only after the order commits.
- **Suggested owner:** Backend/API engineer.

---

### M4 — Rate limiting gaps: password-reset, token-refresh, payments, and no global limiter

- **Severity:** Medium
- **Location:** `src/presentation/middleware/rateLimiter.middleware.ts` (only `authRateLimiter` exists), `src/presentation/routes/v1/auth.routes.ts:36-53, 62-73`, `src/presentation/routes/v1/payment.routes.ts`, `src/app.ts` (no app-level limiter)
- **Description:** `authRateLimiter` (10 / 15 min / IP) is applied only to `/auth/register`,
  `/auth/login`, `/auth/forgot-password`. It is **not** applied to `/auth/reset-password`,
  `/auth/refresh`, `/auth/change-password`, or any `/payments/*` route, and there is no global
  fallback limiter (the `CONSTANTS.RATE_LIMITS.API` preset is defined but unused). Additionally,
  `app.set('trust proxy', ...)` is never configured, so behind a load balancer the limiter keys on
  the proxy IP (all clients share one bucket).
- **Impact:** Reset-token brute force (mitigated by 256-bit tokens, but still an uncontrolled
  endpoint), unbounded refresh/checkout abuse, and no baseline protection against generic
  request floods or scraping.
- **Remediation:** Add a global limiter in `app.ts`; add dedicated limiters to `/auth/reset-password`,
  `/auth/refresh`, `/auth/change-password`, `/payments/checkout-session`, `/payments/webhook`
  (keyed sensibly, e.g. by account for authenticated routes). Configure `trust proxy` to match the
  deployment. Reconsider `skip: () => NODE_ENV === 'test'` — prefer per-test control.
- **Suggested owner:** Backend/API engineer.

---

### M5 — Coupon `perUserLimit` never enforced

- **Severity:** Medium
- **Location:** `src/domain/services/OrderPricingCalculator.ts:22-45` (`validateCoupon` checks only global `usageLimit`), `src/application/services/OrderService.ts:114-119`, `src/application/services/CouponService.ts:146-227` (`perUserLimit` field never read)
- **Description:** Coupons carry `perUserLimit` (seed data sets it to 1 or 2), but nothing tracks
  per-user redemptions. `OrderService.createOrder` re-validates and re-applies a coupon on every
  order and just bumps a global `usedCount`.
- **Impact:** A single customer can redeem a "one per customer" discount on every order until the
  global `usageLimit` is exhausted — revenue leakage and promo abuse.
- **Remediation:** Record `(couponId, userId)` redemptions (dedicated collection or array on the
  coupon) and enforce `perUserLimit` in `validateCoupon` with the ordering user's id in scope.
- **Suggested owner:** Backend/API engineer.

---

### M6 — Reviews are auto-approved and flagged "verified purchase" with no purchase check

- **Severity:** Medium
- **Location:** `src/application/services/ReviewService.ts:33-64`
- **Description:** `createReview` writes `status: ReviewStatus.APPROVED` and
  `isVerifiedPurchase: true` unconditionally. There is no check that the user ever ordered the
  product. The only guard is one-review-per-user-per-product.
- **Impact:** Any authenticated user can post publicly visible, "verified", auto-approved reviews
  for any product, directly moving `averageRating` (`syncProductRating`). Enables review bombing /
  fake-review inflation and defeats the moderation workflow the product advertises. Review
  `title`/`comment` are also stored without sanitisation — stored-XSS risk in any consumer that
  renders them as HTML.
- **Remediation:** Verify a delivered/paid order containing the product before allowing a review;
  set `isVerifiedPurchase` from that check; default new reviews to `PENDING` unless the platform
  intends auto-publish. Length-limit and treat `title`/`comment` as untrusted text.
- **Suggested owner:** Backend/API engineer.

---

### M7 — File-upload type check trusts the client-supplied MIME only

- **Severity:** Medium
- **Location:** `src/presentation/middleware/upload.middleware.ts:8-22`
- **Description:** `fileFilter` accepts a part solely on `file.mimetype`, which is taken from the
  multipart `Content-Type` header the client sets — trivially spoofed. There is no magic-byte /
  content sniff, and `file.originalname` is used unsanitised as the extension in
  `CloudinaryProvider.upload` (`file.originalname.split('.').pop()`).
- **Impact:** Non-image content (HTML, SVG with script, polyglots) can be uploaded with
  `Content-Type: image/png`. Current storage is in-memory and the provider is a stub, so impact is
  limited today, but becomes real once a live Cloudinary/S3 integration serves these files.
- **Remediation:** Validate real content type from the buffer (`file-type`), enforce an extension
  allow-list derived from the detected type, generate server-side random filenames, and ensure the
  storage bucket serves user uploads with `Content-Disposition: attachment` / a sanitising CDN and
  never from an executable path.
- **Note:** `CloudinaryProvider`, the Stripe key fallback (`sk_test_mock_dummy_key_...`), and the
  Nodemailer offline transport are **mock/stub implementations**. A buyer should be told the
  payment-capture, image-storage and email-delivery paths are not wired to live providers.
- **Suggested owner:** Backend/API engineer.

---

### L1 — `JWT_SECRET` minimum length only 16 characters

- **Severity:** Low
- **Location:** `src/config/env.ts:23`
- **Description:** `z.string().min(16)`. Best practice for HS256 is ≥ 32 bytes of high-entropy
  material. `.env.example` also ships a human-readable placeholder that would pass the check.
- **Remediation:** Raise to `min(32)`; document that the value must be random (e.g. `openssl rand -base64 48`).

---

### L2 — CORS: wildcard short-circuit with credentials; rejections surface as 500

- **Severity:** Low
- **Location:** `src/app.ts:48-67`
- **Description:** The origin callback allows any origin when `allowedOrigins.includes('*')` while
  `credentials: true` is set — if `CORS_ORIGIN=*` is ever configured, this is an
  insecure credentialed-CORS config. Also, a disallowed origin calls
  `callback(new Error('Origin not allowed by CORS policy'))`, which propagates to `errorHandler` as
  a non-operational error → HTTP 500 (and, in non-prod, leaks the message) rather than a clean 403.
- **Remediation:** Reject `*` when `credentials: true`; return `callback(null, false)` for
  disallowed origins (browser enforces, server returns 200 without ACAO) or a dedicated 403.

---

### L3 — Helmet CSP allows `'unsafe-inline'`; CORP set to `cross-origin`

- **Severity:** Low
- **Location:** `src/app.ts:26-46`
- **Description:** `scriptSrc`/`styleSrc` include `'unsafe-inline'` and `imgSrc` allows all
  `https:`; `crossOriginResourcePolicy` is loosened to `cross-origin`. For a JSON API these mostly
  matter only for the Swagger UI page, but they weaken the default posture and the hardening the
  `security(hardening)` commit claims.
- **Remediation:** Scope the permissive CSP to the `/api/docs` route only; keep a strict
  `default-src 'none'` style policy for API responses; restore `crossOriginResourcePolicy: same-site`
  unless cross-origin asset embedding is actually required.

---

### L4 — Logging: no Pino redaction; stack traces and `debug` level by default

- **Severity:** Low
- **Location:** `src/shared/logger/Logger.ts:9-31`, `src/shared/errors/errorHandler.ts:27-38`, `src/config/env.ts:53` / `.env.example` (`LOG_LEVEL=debug`)
- **Description:** The Pino instance has no `redact` paths configured, so any future
  `logger.info({ req })` / `{ user }` / `{ body }` call would emit tokens, passwords or PII in the
  clear. The error handler logs full `error.stack` for non-operational errors (acceptable server-
  side, but there is no scrubbing). `LOG_LEVEL` defaults to `debug`.
- **Remediation:** Add a `redact` list (`req.headers.authorization`, `*.password`, `*.token`,
  `*.refreshToken`, `*.card`, `*.cvc`, `set-cookie`). Default `LOG_LEVEL` to `info`. Confirm request
  logging never includes bodies (it currently does not — good).

---

### L5 — HTML/content injection into transactional emails

- **Severity:** Low
- **Location:** `src/infrastructure/email/emailTemplates.ts:39-49` and throughout; `NodemailerService`
- **Description:** User-controlled values (`name` = firstName + lastName, product names, shipping
  address fields) are string-interpolated into email HTML with no escaping.
- **Impact:** A user can inject markup into emails they receive (welcome / order / status). No
  cross-user impact in current flows and mail clients block script, so severity is low, but order-
  confirmation emails echo attacker-influenced product/address strings.
- **Remediation:** HTML-escape all interpolated values in `emailWrapper` and per-field renderers.

---

### L6 — Hardcoded development secrets in `docker-compose.yml` and CI

- **Severity:** Low
- **Location:** `docker-compose.yml:48`, `.github/workflows/ci.yml:69-70`
- **Description:** Literal `JWT_SECRET` values are committed for local Docker and CI. They are not
  production credentials, but `docker-compose.yml` sets `NODE_ENV=production` alongside the literal
  key, so a `docker compose up` "production" profile runs with a publicly known signing key.
- **Remediation:** Move compose secrets to an untracked `.env` referenced via `env_file:`; keep CI
  secrets as GitHub Actions secrets or clearly test-only values with `NODE_ENV=test`.

---

### L7 — Swagger UI and OpenAPI JSON served unauthenticated in every environment; spec written to disk at boot

- **Severity:** Low
- **Location:** `src/config/swagger.ts:91-123`, wired in `src/app.ts:96`
- **Description:** `/api/docs` and `/api/docs.json` expose the full API surface with no auth or
  environment gate. `setupSwagger` also does `fs.mkdirSync`/`fs.writeFileSync` into `docs/api/` on
  every startup — a runtime write into the application directory (fails silently on a read-only FS).
- **Remediation:** Gate docs behind `NODE_ENV !== 'production'` or basic auth; remove the
  build-time file write from the request/boot path (generate specs via a script instead).
- **Related:** add a `github-actions` ecosystem block to `.github/dependabot.yml`.

---

### L8 — Redis client has no TLS option for remote hosts

- **Severity:** Low
- **Location:** `src/infrastructure/cache/RedisCacheService.ts:17-51`
- **Description:** When a non-local `REDIS_HOST` is configured the client connects with
  `host/port/password` and no `tls` option, so the AUTH password and cached payloads traverse the
  network in cleartext unless the platform tunnels it.
- **Remediation:** Support a `REDIS_TLS=true` env flag that sets `tls: {}` (and optional CA), and
  document that managed Redis endpoints require it.

---

## 3. Passed checks (verified correct)

These were checked and found sound — buyers should credit them:

- **No secrets in the tree or in git history.** `.env` never committed; `.gitignore` and
  `.dockerignore` both exclude `.env*`; only placeholder `.env.example` is tracked. `dist/`,
  `coverage/`, `node_modules/` not tracked. `git log -p -S` sweeps for live keys are clean.
- **`npm audit` is clean** at every level (0/0/0/0/0 across 625 deps). Dependabot configured for npm.
- **Password hashing:** `bcryptjs` with cost factor 12 (`CONSTANTS.PASSWORD.SALT_ROUNDS`), applied
  via a `pre('save')` hook and again explicitly in reset/change flows. `password` field is
  `select: false`; the `toJSON` transform on `UserModel` strips `password`, `refreshToken`,
  `passwordResetToken`, `passwordResetExpires`, `__v`. No password or hash is returned in any
  controller response or written to logs.
- **Account lockout:** 5 failed logins → 15-minute `lockUntil`; attempts reset on success
  (`UserRepository.incrementLoginAttempts` / `resetLoginAttempts`).
- **Refresh-token rotation works:** on login/refresh a new refresh token is generated and persisted,
  and `refreshToken()` rejects a token whose value does not match the stored one — a rotated (old)
  token is invalidated. Password reset and change both null out `refreshToken` (session revocation).
- **Password-reset token storage:** 32-byte random token, only its SHA-256 hash stored, 1-hour
  expiry, `findByResetToken` filters on `passwordResetExpires: { $gt: now }`.
- **Forgot-password enumeration:** returns the same generic message whether or not the email exists
  (the separate `resetToken`-in-response issue is H1, a different problem).
- **JWT secret is enforced at boot** — `src/config/env.ts` fails fast via Zod `safeParse` if
  `JWT_SECRET` is missing/short (length threshold is the only weakness — see L1).
- **RBAC coverage on mutating routes:** every state-changing admin route is guarded with
  `authenticate` + `authorize(...)` — products, categories, coupons, inventory (router-level),
  analytics (router-level), cache (router-level), users admin ops, order status, review moderation,
  payment refund, email test. No mutating route was found registered without a guard.
- **IDOR checks are present** on the resource-ownership paths reviewed: `OrderService.getOrderById`
  / `cancelOrder` check `order.userId === userId` unless admin; `PaymentService.getPaymentById` /
  `getPaymentByOrderId` check `payment.userId === userId` unless admin;
  `PaymentService.createCheckoutSession` checks `order.userId === userId`;
  `ReviewService.deleteReview` checks `review.userId === userId` unless admin. Cart and wishlist are
  scoped to `req.user.id`.
- **Server-side order pricing:** `createOrder` sources item prices from the DB product/variant, not
  the client; `createOrderSchema` does not accept `price`/`subtotal`/`totalAmount`; totals, tax,
  shipping and discount are computed in `OrderPricingCalculator`. No price-tampering vector found in
  the checkout path. Cart prices are likewise always taken from the product server-side.
- **Mongoose hardening:** `mongoose.set('strictQuery', true)`; repositories validate
  `ObjectId.isValid()` before `findById`/updates; product/category `search` uses `$or` on a RegExp
  object (not string `$where`). No `$where`, `mapReduce`, `$function`, `eval`, `child_process`,
  `vm`, or user-controlled outbound HTTP (no SSRF surface) anywhere in `src/`.
- **Error model:** consistent `AppError` hierarchy with correct status codes (400/401/403/404/409/429/502);
  `errorHandler` distinguishes operational (`warn`) from unexpected (`error`) and returns a
  standard JSON envelope. Production branch returns a generic message (the non-prod branch is H1).
- **Upload constraints partially in place:** 5 MB `fileSize` limit, `memoryStorage` (nothing written
  to disk / web root), MIME allow-list constant (the weakness is trusting client MIME — M7).
- **Security regression tests exist** (`tests/unit/security.test.ts`) covering Helmet headers, CORS
  origin rejection, a hardcoded-secret scan, and a NoSQL-sanitisation smoke test.

---

## 4. Remediation priority for sale

1. **C1, C2, C3** — block the sale. Small, localized fixes (webhook verification; make `validate`
   write back + `.strict()` schemas; drop `role` from register). Ship with regression tests.
2. **H1, H2** — fix before buyer security review (`NODE_ENV` default + reset-token response;
   JWT algorithm pin + token-type claim).
3. **M1–M7** — schedule into the remediation backlog; M1 (query sanitisation) and M3 (stock
   atomicity) should be near the top.
4. **L1–L8** — hygiene pass; cheap to clear and each one is a question a diligence checklist will ask.

*Assessment only — no source files were modified. This report is the sole artifact written.*
