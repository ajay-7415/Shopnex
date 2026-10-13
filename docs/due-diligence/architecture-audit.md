# ShopNex API — Architecture Audit (Due Diligence)

**Date:** 2026-09-01
**Scope:** `src/**` — Clean Architecture integrity, dependency direction, dead code, duplication, structural consistency, DI hygiene.
**Mode:** Assessment only. No source files were modified.
**Method:** Import-graph grep per layer, full read of the composition root, every service, every model, every controller, all routes, middleware, and shared utilities.

---

## Summary

**Architecture-matches-the-claim score: 3 / 5**

The skeleton the README advertises is real and mostly load-bearing. The five layer folders exist, the dependency arrows are honored in the large: `src/domain` is genuinely pure (only enums, sibling entities, and `shared/errors` — zero `express`/`mongoose`/`stripe`/`ioredis` imports), `src/infrastructure` repositories implement `application` interfaces and depend only on domain/shared/interface types, controllers are genuinely thin (largest is 98 LOC against a 200 cap) and never touch Mongoose, validation lives in route middleware (no Zod in controllers), and TSyringe is used consistently with `container.ts` as the single composition root. A buyer doing a five-minute skim will find the claim credible.

It loses two points because several specific claims do not survive inspection. There is one hard dependency-direction breach (`application` → `infrastructure` concrete in `PaymentService`), a second smaller one (`presentation` importing `mongoose` in the health route), and `shared/` is not dependency-free (it imports `express` and `config`). More materially, three advertised capabilities are wired only as scaffolding: **Redis caching is never consumed by any application service**, **"automated email notifications" are never triggered by any domain flow** (only a manual admin test endpoint), and **the Stripe webhook is processed without signature verification** (the verifier method exists but is dead). The "100% of routes Zod-validated" and "all source files < 300 LOC" claims are both false by small margins. Layer purity is good; the honesty of the feature-completeness story is the weak point, along with pervasive copy-paste in repositories, pagination, and coupon math.

**Dependency-direction violations: 2** (plus 2 `shared/` framework-purity leaks listed separately).
**Dead-code candidates: 9.**

---

## Top 3 must-fix items

1. **Invert the Stripe dependency.** `src/application/services/PaymentService.ts:4` imports the concrete `StripeProvider` from `infrastructure/` and injects it untyped (`:23`). Introduce `IPaymentGateway` in `application/interfaces/`, bind it in `container.ts`, and inject by token. This is the only genuine inward-arrow break in the codebase.
2. **Verify Stripe webhooks.** `PaymentController.handleWebhook` (`src/presentation/controllers/PaymentController.ts:18`) passes `req.body` straight to `PaymentService.handleWebhook(event: any)` (`src/application/services/PaymentService.ts:89`). `StripeProvider.constructWebhookEvent` (`src/infrastructure/payment/StripeProvider.ts:84`) — the signature check — is never called, and `express.json()` has already discarded the raw body needed to verify. Anyone who can POST to `/api/v1/payments/webhook` can mark orders paid/refunded.
3. **Collapse the duplicated coupon engine.** `CouponService.validateCoupon` (`src/application/services/CouponService.ts:146-227`) reimplements the same active/expiry/usage/min-order checks and percentage/fixed discount math as the domain service `OrderPricingCalculator` (`src/domain/services/OrderPricingCalculator.ts:22-63`), with different rounding (`Math.round(x*100)/100` vs `Number(x.toFixed(2))`). The "validate coupon" endpoint and actual order placement can therefore disagree on the discount. Route both through `OrderPricingCalculator`.

---

## Violations (must-fix)

| # | `file:line` | Rule broken | Suggested fix |
|---|-------------|-------------|---------------|
| V1 | `src/application/services/PaymentService.ts:4` (and injection at `:23`) | Dependency direction: `application` imports an `infrastructure` **concrete** (`StripeProvider`). All other external deps use an `I*` token (`IEmailService`, `IStorageProvider`, `ICacheService`, `IPaymentRepository`). | Add `application/interfaces/IPaymentGateway.ts`; move the `ICreate*`/`IRefundResult` param types there; `container.register('IPaymentGateway', { useClass: StripeProvider })`; `@inject('IPaymentGateway')`. |
| V2 | `src/presentation/routes/health.routes.ts:2` (used at `:57`) | Presentation must not touch the database directly. `import mongoose` + `mongoose.connection.readyState` in a route handler. | Expose readiness via an injected `IHealthService` / extend `ICacheService`-style probe; or a `database.ts` `getConnectionState()` helper in `config/`. |
| V3 | `src/shared/utils/apiResponse.ts:1` | README claim "`shared/` depends on nothing"; imports `express` (`Response`). | Accept a minimal `{ status; json; send }` structural type, or relocate these HTTP helpers to `presentation/http/`. |
| V4 | `src/shared/errors/errorHandler.ts:1,4` | `shared/` imports `express` (`Request/Response/NextFunction`) **and** `config/env`. The global error handler is really presentation middleware. | Move `errorHandler.ts` to `src/presentation/middleware/`; keep only the `AppError` hierarchy in `shared/errors/`. |
| V5 | `src/shared/logger/Logger.ts:2`, `src/shared/utils/pagination.ts:1` | `shared/` depends on `config/` (`env`, `CONSTANTS`) — not one of the five layers, so `shared` is not self-contained. | Inject log level / pagination bounds as function args or a tiny `shared/config.ts` with defaults; let `config/` override at bootstrap. |
| V6 | `src/infrastructure/database/repositories/UserRepository.ts:183-195` | Business rule (auth policy: 5 failed attempts, 15-min lock — `:184-185`) lives in the infrastructure repository. `AuthService` only reads the resulting `lockUntil`. | Move threshold/duration into `AuthService` (or a `LoginAttemptPolicy` domain service); repository just persists `loginAttempts` / `lockUntil`. |
| V7 | `src/infrastructure/database/models/UserModel.ts:133-150` | Auth logic in a Mongoose model: password-hash `pre('save')` hook, `comparePassword`, `isLocked`. `AuthService` separately hashes with `bcrypt` directly (`AuthService.ts:216-217, 244-245`) — split ownership of the same rule. | Pick one owner. Recommend hashing + comparison in `AuthService` (already the de-facto owner); drop the model hook and methods. See D-cluster C1 (double-hash risk). |
| V8 | `src/presentation/controllers/PaymentController.ts:18` → `src/application/services/PaymentService.ts:89` | Untrusted input: webhook event consumed with no signature verification; `constructWebhookEvent` (`StripeProvider.ts:84`) is dead. | Mount `express.raw({type:'application/json'})` on the webhook route only, call `gateway.constructWebhookEvent(rawBody, sig)` in the controller, pass the verified `Stripe.Event` to the service. |
| V9 | `src/application/services/OrderService.ts` (309 LOC) | README §Security "all source files under 300 LOC". | Extract order-item assembly + stock reservation/restoration into an `OrderFulfillment` helper or push into the repository. |
| V10 | `src/presentation/routes/v1/user.routes.ts` (109 LOC) | README §Security "routes under 100 LOC". | Split `/me/*` (profile + address book) from `/users/*` admin management into two routers. |
| V11 | `src/presentation/routes/v1/analytics.routes.ts` (no `validate()` on any route); no `analytics.validator.ts` / `upload.validator.ts` exist | README §Security "100% of routes strictly validated using Zod schemas before hitting controllers". | Add query validators for analytics date-range/limit params and for `upload` multipart fields, or soften the README claim. |
| V12 | `src/presentation/routes/health.routes.ts:21,63`; `src/app.ts:102-107`; `src/shared/errors/errorHandler.ts:42-77` | README "All API responses MUST use these helpers" — these hand-roll the JSON envelope instead of `apiResponse.ts`. | Route health + 404 through `sendSuccess`; give `errorHandler` a shared `sendError` helper in `apiResponse.ts`. |

### Not violations (checked, OK)
- `src/domain/**` — no `application`/`infrastructure`/`presentation` imports, no framework imports. Clean.
- `src/infrastructure/**` — imports only `domain`, `shared`, `application/interfaces`, and `application/dtos/*QueryDto` (the latter are referenced by the repository interfaces themselves, e.g. `ICategoryRepository.ts:2`, so this is contract-driven, not a leak — though defining query params as interface-local types would be tidier).
- Controllers — none import `infrastructure`, `mongoose`, or models; none contain Zod parsing or DB calls.
- DI — every service/repository is `@injectable`; controllers inject via `@inject`; `container.resolve` appears only in route factories and the health route (composition boundary), never inside a controller/service.

---

## Dead-code candidates

| # | Symbol / file | `path:line` | Confidence | How to confirm |
|---|---------------|-------------|-----------|----------------|
| DC1 | `constructWebhookEvent` (Stripe signature verifier) | `src/infrastructure/payment/StripeProvider.ts:84` | High | `grep -rn constructWebhookEvent src` → definition only. Webhook path (V8) bypasses it. |
| DC2 | `IEmailService.sendOrderConfirmation` + `renderOrderConfirmationTemplate` | `src/application/interfaces/IEmailService.ts:37`; `src/infrastructure/email/emailTemplates.ts:51` | High | No caller anywhere; `OrderService.createOrder` sends no email. `grep -rn sendOrderConfirmation src`. |
| DC3 | `IEmailService.sendPasswordReset` + `renderPasswordResetTemplate` | `IEmailService.ts:44`; `emailTemplates.ts:141` | High | `AuthService.forgotPassword` (`AuthService.ts:182-203`) generates a token, returns it in the HTTP body in non-prod, and never calls the mailer. |
| DC4 | `IEmailService.sendOrderStatusUpdate` + `renderOrderStatusTemplate` | `IEmailService.ts:38`; `emailTemplates.ts:121` | High | No caller. `OrderService.updateOrderStatusAdmin` sends nothing. |
| DC5 | `RedisCacheService` unused by application tier | `src/infrastructure/cache/RedisCacheService.ts`; consumed only by `CacheController.ts` + `health.routes.ts:50` | High (as "caching layer") | `grep -rn "ICacheService" src/application` → **0 hits**. No read path is cached; README "multi-tier Redis caching / automatic TTL invalidation" is scaffolding. |
| DC6 | `generateSlug` (random-suffix variant) | `src/shared/utils/slugify.ts:7` | Medium-High | Only `toSlug` is imported (`ProductService.ts:13`, `CategoryService.ts:11`). `grep -rn "generateSlug" src` → definition + re-export only. Could be intended public API. |
| DC7 | `UserModel.comparePassword` (schema method) | `src/infrastructure/database/models/UserModel.ts:142` | High | `grep -rn "comparePassword" src` → definition + interface decl only. `AuthService` uses `bcrypt.compare` directly. (`isLocked` at `:148` IS used — `UserRepository.ts:191`.) |
| DC8 | `INVENTORY_SWAGGER_DOCS` export | `src/presentation/routes/v1/inventory.docs.ts:79` | High (the export); Medium (the pattern) | Never imported. The `@swagger` JSDoc above it is picked up by swagger-jsdoc as text (file is in the `apis` glob, `config/swagger.ts:79`), but the `= true` constant is pointless, and **no other route module** splits docs this way — the "pattern" was never adopted. |
| DC9 | `IEmailService.sendEmail` (public) + `SendEmailOptions` | `IEmailService.ts:35` | Medium | Only the typed `send*` wrappers are used internally; `grep -rn "\.sendEmail(" src`. |

**Reachability note:** every `src/**` file except the above is reachable from `src/server.ts` → `src/app.ts` → `src/container.ts` / `presentation/routes/v1/index.ts`. `src/infrastructure/database/seeds/*` is reachable only via the `npm run seed` entry (`seed.ts`), which is expected.

---

## Duplication

### C1 — Password hashing owned in two places (with a latent double-hash bug)
- `src/infrastructure/database/models/UserModel.ts:133-139` — `pre('save')` hashes `password` when `isModified('password')`.
- `src/application/services/AuthService.ts:216-217` (`resetPassword`) and `:244-245` (`changePassword`) — hash manually with `bcrypt`, then call `userRepository.update(...)`, which does `Object.assign(user, data); await user.save()` (`UserRepository.ts:93-94`). The pre-save hook then re-hashes the already-hashed value.
- `register` (`AuthService.ts:82-88`) instead passes the **raw** password and relies on the hook.
- **Consequence:** after a password reset/change, the stored hash is `bcrypt(bcrypt(pw))`, but `login` compares with a single `bcrypt.compare` (`AuthService.ts:123`) → login fails post-reset unless a test masks it.
- **Extraction:** one `PasswordHasher` (in `AuthService` or a small domain/util service); remove the model hook; `register` hashes explicitly like the others.

### C2 — Coupon validation + discount math (two engines)
- `src/application/services/CouponService.ts:146-227` (`validateCoupon`): active / not-yet-started / expired / usage-limit / min-order checks + percentage-with-cap / fixed discount, `Math.round(x*100)/100`.
- `src/domain/services/OrderPricingCalculator.ts:22-45` (`validateCoupon`) + `:50-63` (`calculateCouponDiscount`): the same checks and math, `Number(x.toFixed(2))`.
- The recent `OrderPricingCalculator` extraction (commit `739f4aa`) rewired `OrderService` only; `CouponService` kept its copy.
- **Extraction:** delete the bodies in `CouponService.validateCoupon`, delegate to `OrderPricingCalculator`. Keep only the category/product-applicability checks (`CouponService.ts:175-203`) there or move those into the calculator too.

### C3 — Pagination clamping / meta, three conventions
- Use `shared/utils/pagination.ts`: `ProductService.ts:116,125`, `CategoryService.ts:76,85`, `UserService.ts:88,101`, `InventoryService.ts:46,62`.
- Hand-rolled inline: `OrderService.getUserOrders` (`:169-170`) + `getAllOrdersAdmin` (`:240-241`); `CouponService.listCoupons` (`:80-82,98`).
- Response envelope also diverges: `OrderController.getUserOrders` (`:19-20`) returns `{orders,total,page,limit,totalPages}` inside `data` via `sendSuccess`; `CouponController.listCoupons` (`:41-51`) re-maps to `meta` for `sendPaginatedSuccess`; `UserController.listUsers` (`:70-72`) passes `meta` straight through.
- **Extraction:** make every list service return `{ items, meta }` from `parsePagination`/`buildPaginationMeta`; every list controller call `sendPaginatedSuccess(res, items, meta, msg)`.

### C4 — Repository `toEntity` mappers (~10 near-identical copies)
- `ProductRepository.ts:11-37`, `CategoryRepository.ts:10-15`, `UserRepository.ts:15-30`, `OrderRepository.ts` (7 refs), `CartRepository.ts`, `CouponRepository.ts`, `ReviewRepository.ts`, `PaymentRepository.ts`, `WishlistRepository.ts`, `AnalyticsRepository.ts`.
- Every one: `doc.toJSON()`, `json.id = doc._id.toString()`, ObjectId→string coercion for ref fields, `Map`→object for `attributes`.
- Plus the guard `if (!mongoose.Types.ObjectId.isValid(id)) return null` repeated in every `findById`.
- **Extraction:** `infrastructure/database/BaseRepository<TDoc, TEntity>` with a protected `mapId`/`objectIdGuard`, or a free `mongoMapper(doc, refFields[])` helper. Entity-specific reshaping (variants, addresses) stays in a `protected toEntity` override.

### C5 — `if (!req.user) throw new AuthenticationError()` boilerplate
- Repeated 8× in `src/presentation/controllers/UserController.ts:18,24,30,37,43,49,56,63`; also `AuthController`. Other controllers instead use `req.user!` non-null assertion (`OrderController.ts:12`, `PaymentController.ts:11-12`).
- **Extraction:** since `authenticate` middleware already guarantees `req.user`, add a typed `AuthedRequest` and drop the guards; or a `currentUser(req)` helper that throws once.

### C6 — Cart totals vs order pricing
- `CartService.recalculateCart` (`src/application/services/CartService.ts:16-23`) and per-item `Number((price*qty).toFixed(2))` at `:107,123,181-183` duplicate `OrderPricingCalculator.calculateItemTotal` (`:84-86`) and the `Math.max(0, subtotal - discount)` shape.
- **Extraction:** reuse `OrderPricingCalculator.calculateItemTotal`; consider a `calculateCartTotals(items, discount)` sibling on the calculator.

---

## Inconsistencies (per-module deviation from the standard shape)

Standard shape observed: `routes/v1/<m>.routes.ts` (thin, `getController` factory, `validate()` per route) → `controllers/<M>Controller.ts` (`@injectable`, arrow-prop handlers, `apiResponse` helpers) → `services/<M>Service.ts` (`@injectable`, `@inject` interface tokens) → `interfaces/I<M>Repository.ts` + `dtos/<m>.dto.ts` + `validators/<m>.validator.ts`; domain `entities/<M>.ts` + enums.

| Module | Deviation(s) |
|--------|--------------|
| payment | `IPaymentGateway` interface missing → `PaymentService` depends on the concrete (V1). Webhook route unvalidated + unverified (V8). Controller uses `req.user!` not a guard. |
| analytics | No validator file, no `validate()` on any route (V11). No domain entity (operates on Order/Product aggregates) — acceptable but unlike every other module. Service returns bare `{ reviews/... , total }` shapes, no `meta`. |
| inventory | Only module with a separate `*.docs.ts` (DC8). No domain entity; `stock_status` derivation (`InventoryService.ts:20-28`) is domain logic with no domain home. `getInventory` filters `lowStockOnly` in memory *after* DB pagination (`:54-58`) so `meta.total` is wrong for that flag. |
| upload | No validator file (multipart handled by `upload.middleware.ts`); acceptable but inconsistent with "100% validated". |
| email | Not a domain module: no entity, no service (controller injects `IEmailService` directly). Only `sendWelcomeEmail` reachable; controller method is a manual "test email" (`EmailController.ts:13`). |
| cache | Same: no service, controller injects `ICacheService`. Not consumed anywhere else (DC5). |
| order | `OrderService` 309 LOC (V9). Bespoke pagination + envelope (C3). Status-transition rules (`OrderService.ts:206-208,263-270,302-304`) live in the app service with no `OrderStatus` transition map in `domain/`. |
| coupon | Parallel coupon engine (C2). Bespoke pagination (C3). |
| user | `user.routes.ts` 109 LOC (V10). Only module that consistently guards `req.user` (C5) — the rest don't. Uniquely uses `sendNoContent` (`UserController.ts:96`). |
| auth | `AuthService` reads `config/env` directly (`:22`) rather than injected config; hashes passwords itself while the model also does (C1). `JwtPayload` type redefined in `auth.middleware.ts:6-10` vs `auth.dto.ts`. |
| review | `createReview` auto-sets `ReviewStatus.APPROVED` (`ReviewService.ts:56`) despite a moderation flow + enum — business rule, not architecture, but note. `getProductReviews` takes `(page, limit)` positional args while sibling services take a `query` object. |
| wishlist | `WishlistService` injects another **application service** `CartService` (`WishlistService.ts:4,16`) — allowed but the only service-to-service dependency; `moveToCart` returns `cart: any`. |
| product / category | Closest to the reference shape. Minor: `ProductRepository` 253 LOC (under cap). |

Cross-cutting:
- **No mechanical boundary enforcement.** `.eslintrc.json` has no `no-restricted-imports` / `import/no-restricted-paths` / `eslint-plugin-boundaries`. Layering is convention-only, which is why V1/V2 slipped in.
- **README ↔ route drift.** README advertises `GET /analytics/dashboard|revenue|orders`; actual routes are `/overview|/sales|/top-products|/order-status`. README omits `/emails`, `/cache`. Test/coverage badges vary between files (94% vs "70%+", "43 suites" vs "37 suites, 370+ tests").
- **`env` read directly in adapters** (`StripeProvider.ts:3,32`, `NodemailerService`, `AuthService.ts:22`) rather than via injected config — hurts testability the DI setup otherwise buys.

---

## Refactor plan (ordered; each item ≈ one PR)

| # | PR | Scope | Suggested owner |
|---|----|-------|-----------------|
| 1 | **Add import-boundary lint** | Add `eslint-plugin-boundaries` (or `import/no-restricted-paths`) encoding the five-layer rules; run in CI. Makes every later PR verifiable and prevents regressions. No source changes beyond fixing whatever it flags (expect V1, V2). | general-purpose |
| 2 | **Invert Stripe (V1, DC1, part of V8)** | New `application/interfaces/IPaymentGateway.ts`; move Stripe param/result types onto it; `container.ts` binds token; `PaymentService` injects `@inject('IPaymentGateway')`. Keep `StripeProvider` as the impl. | general-purpose |
| 3 | **Verify webhooks (V8)** | Webhook-only `express.raw()` mount in `app.ts`/`payment.routes.ts`; controller calls `gateway.constructWebhookEvent(raw, sig)`; service takes `Stripe.Event`. Add a rejection test. | general-purpose |
| 4 | **Unify coupon engine (C2, top-fix 3)** | Delete duplicated checks/math in `CouponService.validateCoupon`; delegate to `OrderPricingCalculator`; move applicability checks into the calculator or a `CouponPolicy` domain service. Reconcile rounding. | general-purpose |
| 5 | **Own password hashing once (C1, V7)** | Remove `UserModel` `pre('save')` hook + `comparePassword` (DC7); `AuthService.register` hashes explicitly; add a test for login-after-reset. | general-purpose |
| 6 | **Move lockout policy up (V6)** | Threshold/duration constants + decision in `AuthService` (or `LoginAttemptPolicy` domain service); `UserRepository` only persists counters. | general-purpose |
| 7 | **Normalize pagination + response envelope (C3)** | Every list service returns `{ items, meta }` via `shared/utils/pagination`; every list controller uses `sendPaginatedSuccess`. Touches order, coupon services + their controllers. | general-purpose |
| 8 | **`BaseRepository` / mongo mapper (C4)** | Extract `toEntity` scaffolding + ObjectId guard; migrate the 10 repositories one commit each within the PR. | general-purpose |
| 9 | **Relocate HTTP concerns out of `shared/` (V3, V4, V12)** | Move `errorHandler.ts` → `presentation/middleware/`; add `sendError` to `apiResponse.ts`; route health + 404 through the helpers; make `apiResponse` framework-free via a structural `Response` type. | general-purpose |
| 10 | **Wire or remove email (DC2–DC4, DC9)** | Decide: either inject `IEmailService` into `AuthService`/`OrderService` and actually send on register / order-confirm / reset / status-change, or delete the unused interface methods + templates and drop the README claim. | general-purpose |
| 11 | **Wire or remove caching (DC5)** | Either add a cache-aside decorator/util around `ProductService`/`CategoryService` reads with TTL invalidation on write, or demote the README claim and keep `RedisCacheService` for the admin/health surface only. | general-purpose |
| 12 | **Split oversized files (V9, V10)** | `OrderService` → extract fulfillment/stock helper; `user.routes.ts` → `me.routes.ts` + `users.admin.routes.ts`. | general-purpose |
| 13 | **Consistency sweep (Inconsistencies table)** | `analytics`/`upload` validators; `AuthedRequest` type to kill the `req.user` guards (C5); positional→object args in `ReviewService`; README route/badge reconciliation; inject `env` instead of importing it in adapters. | general-purpose |
| 14 | **Dead-code removal (DC6, DC8, leftovers)** | Delete `generateSlug` if PRs above don't adopt it; delete `inventory.docs.ts` `INVENTORY_SWAGGER_DOCS` (keep or inline the JSDoc); remove any now-unreferenced template exports. | general-purpose |

---

## Appendix — evidence index

- Layer import scans: `src/domain` (8 import lines, all internal/enums/shared), `src/application` (only outward import is `PaymentService.ts:4`), `src/infrastructure` (domain/shared/interfaces/QueryDtos only), `src/presentation` (only `health.routes.ts:2` reaches a framework/DB module), `src/shared` (`express` in `apiResponse.ts:1` + `errorHandler.ts:1`; `config` in `Logger.ts:2`, `pagination.ts:1`, `errorHandler.ts:4`).
- Composition root: `src/container.ts` (all concretes; `StripeProvider` bound as its own class token, `:56`).
- LOC (`wc -l`): controllers max `UserController.ts` 98; routes max `user.routes.ts` 109; services max `OrderService.ts` 309; also `ProductRepository.ts` 253, `seedData.ts` 292.
- Module matrix: 11 validators (no `analytics`, `upload`); 13 DTOs (no `email`, `cache`); 13 interfaces (no `IPaymentGateway`); 9 domain entities (no `Analytics`/`Inventory`/`Upload`).
- Unused-symbol greps: `comparePassword`, `generateSlug`, `sendOrderConfirmation`, `sendPasswordReset`, `constructWebhookEvent`, `INVENTORY_SWAGGER_DOCS`, `ICacheService` (in `src/application`) — all return definition/registration sites only.
