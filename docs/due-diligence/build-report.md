# Build & Deploy Verification Report

## December 2026 coverage snapshot

The local Windows run on December 17, 2026 took **543.666 seconds** (about **9 minutes 4 seconds**). Jest reported **425 passing tests**, **two readiness failures** caused by a fixture that tried to mock a non-configurable Mongoose property, and **three skipped MongoDB tests**. The MongoDB suite requires a live test database configured with `SHOPNEX_TEST_MONGODB_URI`.

| Metric | Exercised | Measured | Coverage |
| --- | ---: | ---: | ---: |
| Statements | 7,634 | 8,218 | 92.89% |
| Branches | 874 | 1,102 | 79.31% |
| Functions | 289 | 326 | 88.65% |
| Lines | 7,634 | 8,218 | 92.89% |

Line coverage counts the measured source lines executed by the tests. In this run, tests executed 7,634 lines and left 584 unexercised. Branch coverage counts the alternatives taken at decision points. For example, a test can exercise a successful checkout while leaving the payment-failure branch untested. These measurements describe the code the tests reached. Assertions determine which outcomes the tests verified.

The snapshot used the following command with Jest's V8 coverage provider. The project sets a 70% global threshold for each of the four metrics.

```bash
npm run test:coverage -- --maxWorkers=2 --silent --forceExit=false --coverageReporters=text-summary
```

## September 2026 baseline

**Repo:** shopnex-api (TypeScript / Express 5 REST API)
**Commit verified:** `3eb0c71` (branch `main`, clean working tree)
**Date:** 2026-09-01
**Mode:** ASSESSMENT ONLY — no files were modified. Every issue below is recorded, not fixed.
**Host:** Windows 11, Node `v24.12.0`, npm `11.6.2` (machine with primed npm cache + SSD)

---

## 1. Verdict

| Area | Result |
| --- | --- |
| `npm ci` | PASS |
| `npm run typecheck` | PASS (0 errors) |
| `npm run lint` | PASS (0 errors, 0 warnings) |
| `npm run format:check` | PASS |
| `npm test` | PASS — 43 suites / 406 tests, 93.94% line coverage |
| `npm run build` + `dist/` | PASS |
| `node dist/server.js` clean-fail (no env) | PARTIAL — clear message, but delivered as an uncaught exception with a raw stack trace |
| `node dist/server.js` clean-fail (no DB) | PASS — handled, logs `ECONNREFUSED`, `exit 1` (verbose object dump) |
| `npm audit --audit-level=high` | PASS (0 vulnerabilities) |
| Docker build / compose | NOT TESTED — Docker not installed on host. Static review finds a **build-breaking `.dockerignore` bug** (see §4). |
| `.env.example` vs code | 2 vars consumed in code are absent from the Zod schema (see §5) |
| README "clone to running in under 2 minutes" | **FALSE** — see §6 |

Nothing in the local cold path blocks a sale. The Docker path is very likely broken, and two onboarding claims in the README are inaccurate.

---

## 2. Environment / prerequisites

| Check | Finding |
| --- | --- |
| `node -v` | `v24.12.0` used for this run. README requires `v20.x or later`; CI pins `20.x`. |
| `npm -v` | `11.6.2`. README requires `v10.x or later`. OK. |
| `package.json` `engines` | **ABSENT.** No `engines`, no `.nvmrc`, no `.node-version`, no Volta pin. Nothing enforces the Node 20.x the README/CI assume; a buyer on Node 18 or 24 gets no guard rail. |
| `package-lock.json` | Present, committed, in sync (`npm ci` succeeded without rewriting it). |

---

## 3. Cold path — commands, results, timing

Run in order from the repo as-is (treated as a fresh clone; `node_modules` deleted before `npm ci`).

| # | Command | Result | Time | Notes |
| --- | --- | --- | --- | --- |
| 1 | `node -v` / `npm -v` | OK | <1s | v24.12.0 / 11.6.2 |
| 2 | `npm ci` | PASS (exit 0) | **~80s** | `added 599 packages`, `found 0 vulnerabilities`. No `postinstall` scripts, no peer-dep errors. 7 deprecation warnings (transitive): `inflight@1.0.6`, `glob@7`/`glob@11`, `rimraf@3`, `@humanwhocodes/config-array`, `@humanwhocodes/object-schema`, and **`eslint@8.57.1` ("no longer supported")**. |
| 3 | `npm run typecheck` (`tsc --noEmit`) | PASS (exit 0) | ~18s | 0 errors. |
| 4 | `npm run lint` (`eslint src/**/*.ts`) | PASS (exit 0) | ~12s | 0 errors, 0 warnings. **Scope gap:** the `lint` script globs `src/**` only — `tests/**` is never linted (contrast `format`/`format:check`, which do cover `tests/**`). `.eslintrc.json` itself has `env.jest` set and would lint tests fine if included. |
| 5 | `npm run format:check` | PASS (exit 0) | ~6s | "All matched files use Prettier code style!" |
| 6 | `npm test` (`jest`, coverage on by default) | PASS (exit 0) | **~106s** (jest self-reported 98.0s) | `Test Suites: 43 passed, 43 total` / `Tests: 406 passed, 406 total` / `Snapshots: 0`. Coverage below. Jest prints: *"A worker process has failed to exit gracefully and has been force exited… tests leaking due to improper teardown"* — masked by `forceExit: true` in `jest.config.js`; suite is green but has an open-handle leak. |
| 7a | `npm run build` (`tsc`) | PASS (exit 0) | ~17s | `dist/` produced, 149 `.js` files, `dist/server.js` present. |
| 7b | `node dist/server.js` with **no env** | Exit 1 | ~1s | Prints a readable message — `❌ Environment validation failed:` / `  JWT_SECRET: Invalid input: expected string, received undefined` — **but** it is `throw`n as an uncaught `Error`, so Node also dumps a full JS stack trace + `Node.js v24.12.0` crash footer. Message is clear; presentation is a crash, not a graceful exit. |
| 7c | `node dist/server.js` with valid `JWT_SECRET`, **no DB** | Exit 1 | ~5s | Handled cleanly: `connectDatabase()` catch logs `ERROR: ❌ Failed to connect to MongoDB` with `connect ECONNREFUSED 127.0.0.1:27017` then `process.exit(1)`. No raw stack trace. Downside: the pino log serializes the entire MongooseServerSelectionError (full topology description, ~50+ lines) at `LOG_LEVEL=info`. |
| 8 | `npm audit --audit-level=high` | PASS (exit 0) | ~3s | `found 0 vulnerabilities` (also 0 at default/`low`). |

### Coverage (`npm test`, v8 provider)

| Metric | % | Threshold (`jest.config.js`) |
| --- | --- | --- |
| Statements | 93.94 | 70 — pass |
| Branches | **78.63** | 70 — pass |
| Functions | 89.56 | 70 — pass |
| Lines | 93.94 | 70 — pass |

Lowest-covered source files: `src/config/database.ts` 31% lines, `src/infrastructure/cache/RedisCacheService.ts` 57.8%, `src/application/services/ProductService.ts` 73.1%, `src/presentation/controllers/AuthController.ts` 72.4%.

**Claim cross-check:**
- README badges `Coverage 94%` and `Tests: 43 Suites | 406 Passed` — suites/tests exact; 94% rounds up from 93.94% statements/lines (branch coverage is only 78.6%).
- README §Test prose still says *"37 suites, 370+ tests"* (line ~152) — **stale**, should read 43 / 406.
- `CHANGELOG.md` [1.1.0] says *"43 test suites, 406 tests with >94% coverage"* — the `>94%` is wrong (93.94%).

---

## 4. Docker path

`docker --version` / `docker compose version` → **`docker: command not found`** (checked in both Git Bash and PowerShell; not on PATH, Docker Desktop not installed on this host). Per instructions, the live Docker build/compose steps were **skipped, not blocked on**.

Static review of the Docker assets:

1. **BUILD-BREAKING: `.dockerignore` excludes `tsconfig.json`.**
   `.dockerignore` lists `tsconfig.json` and `jest.config.js`. The `Dockerfile` `builder` stage does `COPY . .` (which honours `.dockerignore`) then `RUN npm run build`, where `build` is bare `tsc`. With no `tsconfig.json` in the build context, `tsc` finds no project, prints its help text, and **exits 1** (verified locally: `tsc` with no config and no file args → exit 1). So `docker build -t shopnex-api .` — and `docker compose up --build`, since the `api` service builds `target: production` from this same Dockerfile — will fail at the builder stage. `jest.config.js` being ignored is harmless for a prod build; `tsconfig.json` must not be.
2. `Dockerfile` structure is otherwise sound: 4-stage (`base` → `dependencies` → `builder` → `production`), `node:20-alpine`, non-root `USER node`, `npm prune --production` before the final copy, only `package*.json` + `node_modules` + `dist` copied into the runtime image. This is a proper lean multi-stage build — once issue 1 is fixed.
3. `docker-compose.yml`: `version: '3.8'` is obsolete under Compose v2 (warns, not fatal). Mongo 7 + Redis 7 with healthchecks and `depends_on: condition: service_healthy`; `api` gets a hardcoded 32-char `JWT_SECRET`, `MONGODB_URI=mongodb://mongo:27017/shopnex`, `REDIS_HOST=redis`. Looks internally consistent; `docker compose config` validity not verifiable without the binary.
4. `.dockerignore` **does** correctly exclude `node_modules`, `dist`, `.git`, `.github`, `.env`, `.env.*`, `coverage`, `docs`, `tests`, `*.md`, `plan`, `logs` — the spec's required exclusions are all present. The only defect is the over-exclusion in issue 1.
5. `docker-compose.yml` has no `healthcheck` for the `api` service and the README's advertised `GET /health` was not exercised (no runtime).

---

## 5. Config completeness — env vars in code vs `.env.example`

`src/config/env.ts` builds a Zod schema (`envSchema`) of 25 keys and `loadEnv()` fails fast on invalid input. `src/config/index.ts` only re-exports.

### Vars in the `env.ts` Zod schema but missing from `.env.example`
**None.** All 25 schema keys appear in `.env.example`.

### Vars read by the code but NOT in the `env.ts` schema (so not validated at boot)
| Var | Read at | In `.env.example`? | In README matrix? |
| --- | --- | --- | --- |
| `FRONTEND_URL` | `src/app.ts:49-50` (CORS allow-list), `src/infrastructure/email/NodemailerService.ts:96` (email links) | Yes (line 51) | Yes — marked **Required: Yes** |
| `SMTP_SECURE` | `src/infrastructure/email/NodemailerService.ts:32` | Yes (line 28) | Yes — marked **Required: Yes** |

Both are consumed via direct `process.env.*` access and bypass the Zod "fail fast if any required variable is missing" guarantee the file's own docstring advertises. `.env.example` is complete with respect to the code; **`env.ts` is the file that is out of sync** — it should add `FRONTEND_URL` and `SMTP_SECURE` (and the services should read them from the validated `env` object).

### Other observations
- Several already-schema'd vars are *also* read straight from `process.env` instead of the validated `env` object, duplicating defaults and drifting them:
  - `REDIS_HOST` / `REDIS_PORT` / `REDIS_PASSWORD` — `RedisCacheService.ts:18-20`
  - `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` / `EMAIL_FROM` — `NodemailerService.ts:22-32` (note `EMAIL_FROM` fallback here is `Shopnex Store <noreply@shopnex.store>` vs the schema default `noreply@shopnex.com`)
  - `CLOUDINARY_CLOUD_NAME` — `CloudinaryProvider.ts:11` (fallback `shopnex-cloud`)
  - `NODE_ENV` — `rateLimiter.middleware.ts:21`, `health.routes.ts:59`
- `.env.example` has section headers but **no per-variable explanatory comment**; the verifier spec expects "a safe placeholder and a comment" for each.
- README "Environment Variables Matrix" marks `NODE_ENV`, `PORT`, `JWT_ACCESS_EXPIRY`, `JWT_REFRESH_EXPIRY`, `SMTP_HOST`, `SMTP_PORT`, `EMAIL_FROM`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` etc. as **Required: Yes**, but the schema gives every one of them a default. The only variable with no default (genuinely required) is `JWT_SECRET`. The "Required" column is misleading.
- `env.ts` validation is good in substance: `MONGODB_URI` must be a URL, `JWT_SECRET` min 16 chars, `EMAIL_FROM` must be an email, enums on `NODE_ENV`/`LOG_LEVEL`. It just needs to (a) cover the two missing vars and (b) be caught and printed without a stack-trace (see §3 step 7b).

### CI parity (`.github/workflows/ci.yml`)
Runs the same steps in a sensible order (`npm ci` → lint → format:check → typecheck → `test:coverage` → build → `audit:deps`) on Node `20.x`, with Mongo 7 + Redis 7 service containers and `JWT_SECRET`/`MONGODB_URI`/`REDIS_*` injected for the test step. Matches the local cold path. The README CI badge points at `github.com/shopnex/shopnex-api/actions/workflows/ci.yml` — a placeholder org/repo slug (same placeholder used in the clone URL); it will not resolve until the repo is hosted at its real location.

---

## 6. Onboarding claim — "Clone → Install → Test → Build → Run in under 2 minutes"

**Does not hold.** Measured on a warm machine (npm cache primed, SSD) — a *worse* result is expected on a genuinely fresh machine with a cold npm cache.

| Step | Measured |
| --- | --- |
| `git clone` | ~5s (not timed here; small source tree) |
| `npm ci` | ~80s |
| `npm test` | ~106s |
| `npm run build` | ~17s |
| `npm start` (Run) | needs a database — see below |
| **Install + Test + Build subtotal** | **~203s ≈ 3m23s** |

- Even excluding clone and "Run", the three middle steps are ~3.4 minutes — 70% over the 2-minute budget. On a cold npm cache `npm ci` alone is typically 2–4 minutes.
- **"Run" cannot succeed on a bare clone at all via the documented non-Docker path.** `npm start` (and `npm run dev`, and `npm run seed`) call `connectDatabase()`, which `process.exit(1)`s when MongoDB is unreachable. The "Setup" section never tells the user to start MongoDB/Redis; only the separate Docker section brings them up, and `docker compose up --build` (a) adds an image build + base-image pulls and (b) is currently broken by the `.dockerignore` issue in §4.
- The most charitable reading (skip tests, assume Mongo+Redis already running locally) is `clone + npm ci + build + start` ≈ 104s — under 2 min only by dropping the "Test" step the claim explicitly names and by assuming infrastructure a fresh clone does not have.

**Recommendation:** restate the claim honestly, e.g. *"`npm ci` + `npm test` in ~3 minutes; full stack via `docker compose up` once the image is built."* — after fixing the Docker build.

---

## 7. Issues to fix (prioritized) — recorded, NOT applied

**P1 — blocks the Docker onboarding path**
1. `.dockerignore`: remove `tsconfig.json` (and `jest.config.js`) from the ignore list, or `COPY tsconfig.json ./` explicitly in the `builder` stage before `npm run build`. Without it `docker build` / `docker compose up --build` fail at `RUN npm run build`.

**P2 — correctness / claims a buyer will check**
2. `package.json`: add `"engines": { "node": ">=20 <21", "npm": ">=10" }` (and ideally a `.nvmrc` with `20`) to match the README and CI.
3. README: fix the stale "37 suites, 370+ tests" prose to "43 suites / 406 tests"; soften the "94%" / ">94%" coverage wording (actual: 93.94% lines, 78.6% branches) in README badge and `CHANGELOG.md`.
4. README: correct the "clone to running in under 2 minutes" claim (see §6); add "start MongoDB + Redis (or use `docker compose up`)" to the non-Docker Setup steps so `npm start`/`npm run seed` actually work from a clone.
5. `src/config/env.ts`: add `FRONTEND_URL` and `SMTP_SECURE` to `envSchema`; have `app.ts` and `NodemailerService.ts` consume them (and the other Redis/SMTP/Cloudinary vars) from the validated `env` object instead of raw `process.env`.
6. `src/config/env.ts`: catch the `loadEnv()` throw at process entry (`server.ts`) and print `error.message` + `process.exit(1)` instead of letting an uncaught `Error` crash with a stack trace.

**P3 — hygiene**
7. `package.json` `lint` script: widen to cover `tests/**` (`eslint "src/**/*.ts" "tests/**/*.ts"`), matching `format`/CI intent.
8. Jest open-handle leak: a worker is force-exited every run (`forceExit: true` hides it). Run with `--detectOpenHandles` and fix teardown (likely an unclosed ioredis/mongoose mock or an un-`unref`'d timer).
9. `docker-compose.yml`: drop the obsolete `version: '3.8'` key; consider an `api` `healthcheck` hitting `/health`.
10. `.env.example`: add a one-line comment per variable.
11. Dependency freshness: `eslint@8.57.1` is EOL ("no longer supported"); plan a move to ESLint 9 / flat config. Several transitive deprecations (`glob`, `rimraf`, `inflight`) ride along with it.
12. README env matrix "Required" column: only `JWT_SECRET` is truly required (no schema default) — correct the column or add real `.min()`/no-default constraints where "Required: Yes" is intended.

---

## 8. Verify-from-scratch block (for the buyer)

```bash
# Prerequisites: Node 20.x, npm 10+, Docker (for the full-stack path)

git clone <repo-url> shopnex-api && cd shopnex-api

# --- Local toolchain (no DB needed; ~3.5 min warm) ---
npm ci                     # ~80s   expect: "found 0 vulnerabilities"
npm run typecheck          # ~18s   expect: exit 0, no errors
npm run lint               # ~12s   expect: exit 0, no output
npm run format:check       # ~6s    expect: "All matched files use Prettier code style!"
npm test                   # ~100s  expect: 43 suites / 406 tests passed; ~94% lines
npm run build              # ~17s   expect: dist/server.js created
npm audit --audit-level=high   # expect: "found 0 vulnerabilities"

# Compiled server without env should refuse to start with a clear message:
node dist/server.js        # expect: "Environment validation failed: JWT_SECRET ..." then exit 1

# --- Full stack (currently FAILS: see build-report §4, .dockerignore) ---
cp .env.example .env
docker compose up --build  # KNOWN BROKEN until tsconfig.json is removed from .dockerignore
# once fixed:  curl http://localhost:3000/health   -> {"success":true,...}
docker compose down -v
```

*Report generated by build-deploy-verifier pass. Assessment only — no repository files were changed.*
