# Contributing to ShopNex API

Thank you for contributing to ShopNex API! To maintain top-tier valuation and institutional code quality, all contributors must follow this guide.

---

## 🛠️ Development Environment Setup

1. **Clone the repository**:
   ```bash
   git clone https://github.com/shopnex/shopnex-api.git
   cd shopnex-api
   ```
2. **Install dependencies**:
   ```bash
   npm ci
   ```
3. **Configure environment**:
   ```bash
   cp .env.example .env
   ```
4. **Run the test suite**:
   ```bash
   npm test
   ```

---

## 🌿 Branching Strategy

- `main`: Production-ready, fully releasable branch.
- `develop`: Integration branch for upcoming features.
- Feature branches: `feat/<short-feature-name>` (e.g., `feat/coupon-expiry`).
- Bugfix branches: `fix/<issue-name>` (e.g., `fix/cart-item-deduplication`).

---

## 📝 Conventional Commits Standard

Every commit must follow the Conventional Commits 1.0.0 specification:

```
<type>(<scope>): <short imperative subject>

<concise body explaining WHAT was changed and WHY>
```

### Allowed Types:
- `feat`: New feature or user-facing capability.
- `fix`: Bug fix in business logic, routes, or models.
- `refactor`: Code change that neither fixes a bug nor adds a feature.
- `test`: Adding or correcting tests without code changes.
- `perf`: Code change that improves performance.
- `docs`: Documentation changes only.
- `chore`: Tooling, build config, or dependency changes.
- `ci`: CI/CD workflow updates.

### Allowed Backend Scopes:
`(auth)`, `(users)`, `(products)`, `(orders)`, `(cart)`, `(coupons)`, `(cache)`, `(docker)`, `(swagger)`, `(middleware)`, `(validation)`, `(config)`.

---

## 🔴 Code + Test Pairing Mandate

- **Strict Requirement**: Every new route, service, or bug fix **must always be committed together with its automated test in the exact same commit**.
- Never commit production code without its test; never commit tests in a disconnected follow-up commit.
- Every commit in git history must cleanly compile (`npm run build`) and pass tests (`npm test`).

---

## 📐 Architecture & Coding Standards

1. **Max File Size**: No file may exceed 300 lines of code (LOC). Controllers must remain under 200 LOC, routes under 100 LOC.
2. **Layered Decoupling**:
   - `src/presentation/routes/`: Route definitions and middleware bindings only.
   - `src/presentation/controllers/`: Extract request input, invoke application service, return HTTP response.
   - `src/application/services/`: Pure business logic; fully unit-testable.
   - `src/infrastructure/repositories/`: Data Access Layer isolating database queries.
   - `src/application/dtos/`: Zod validation schemas.
3. **Zero Secrets in Source**: No API keys, JWT secrets, or connection strings in code or git history.
4. **Self-Contained Testing**: Tests must run 100% offline without live databases or external cloud credentials.

---

## ✅ Pull Request Checklist

Before submitting a Pull Request, ensure:
- [ ] `npm run lint` passes with 0 warnings.
- [ ] `npm run format:check` passes without formatting diffs.
- [ ] `npm run typecheck` compiles with 0 errors.
- [ ] `npm test` passes completely.
- [ ] `npm run test:coverage` meets or exceeds the 70% coverage threshold.
- [ ] All commits follow the Conventional Commits format and pairing mandate.
