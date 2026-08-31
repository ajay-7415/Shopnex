# ShopNex API — Enterprise E-Commerce Platform Backend

[![CI Pipeline](https://github.com/shopnex/shopnex-api/actions/workflows/ci.yml/badge.svg)](https://github.com/shopnex/shopnex-api/actions)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.3-blue.svg)](https://www.typescriptlang.org/)
[![Node.js](https://img.shields.io/badge/Node.js-20.x-green.svg)](https://nodejs.org/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7.0-brightgreen.svg)](https://www.mongodb.com/)
[![Redis](https://img.shields.io/badge/Redis-7.0-red.svg)](https://redis.io/)
[![OpenAPI 3.0](https://img.shields.io/badge/OpenAPI-3.0-orange.svg)](/api/docs)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

ShopNex API is a production-grade, highly scalable e-commerce backend built with **Node.js, Express, TypeScript, MongoDB (Mongoose), and Redis**. Designed with Clean/Layered Architecture, it features enterprise security hygiene, strict Zod boundary validation, idempotency guards, role-based access control, automated testing (>70% coverage), Redis multi-tier caching, OpenAPI 3.0 interactive documentation, and one-command Docker orchestration.

---

## 🏛️ System Architecture

```
                    ┌─────────────────────────┐
                    │      Client Request     │
                    └────────────┬────────────┘
                                 │
                     [Helmet, CORS, RateLimit]
                     [Request ID, Morgan/Pino]
                                 │
                    ┌────────────▼────────────┐
                    │       HTTP Router       │
                    └────────────┬────────────┘
                                 │
                   [Zod DTO Validation Schema]
                   [JWT Auth / RBAC Guards   ]
                                 │
                    ┌────────────▼────────────┐
                    │    Express Controller   │  (< 200 LOC)
                    └────────────┬────────────┘
                                 │
                    ┌────────────▼────────────┐
                    │    Domain Application   │  (Pure Business Logic)
                    │         Service         │
                    └───────┬───────────┬─────┘
                            │           │
              ┌─────────────▼──┐     ┌──▼─────────────┐
              │  Redis Cache   │     │   Repository   │
              │ (TTL Invalidation)   │ (Mongoose DAL) │
              └────────────────┘     └──┬─────────────┘
                                        │
                             ┌──────────▼──────────┐
                             │    MongoDB Store    │
                             └─────────────────────┘
```

---

## 🚀 2-Minute Quick Start Guide

Get the complete application running locally with tests passing in under 2 minutes:

### 1. Prerequisites
- **Node.js**: `v20.x` or later
- **npm**: `v10.x` or later
- **MongoDB** & **Redis** (or Docker Desktop)

### 2. Clone and Install
```bash
git clone https://github.com/shopnex/shopnex-api.git
cd shopnex-api
npm ci
```

### 3. Environment Configuration
```bash
cp .env.example .env
```

### 4. Run Automated Tests
```bash
npm test
```

### 5. Build and Start
```bash
npm run build
npm start
```
The API will boot and listen at `http://localhost:3000`. Interactive documentation is mounted at `http://localhost:3000/api/docs`.

---

## 🐳 Docker & One-Command Local Setup

Boot the entire stack (Node.js API + MongoDB 7.0 + Redis 7.0) with zero local runtime dependencies:

```bash
docker compose up --build
```

Services exposed:
- **API Server**: `http://localhost:3000`
- **Swagger Docs**: `http://localhost:3000/api/docs`
- **MongoDB**: `localhost:27017`
- **Redis**: `localhost:6379`

To stop and remove containers and volumes:
```bash
docker compose down -v
```

---

## ⚙️ Environment Variables Matrix

| Variable | Description | Default / Example | Required |
|---|---|---|:---:|
| `NODE_ENV` | Runtime environment (`development`, `test`, `production`) | `development` | Yes |
| `PORT` | HTTP port on which the server binds | `3000` | Yes |
| `HOST` | Interface IP binding | `0.0.0.0` | No |
| `MONGODB_URI` | Connection URI for MongoDB cluster or replica set | `mongodb://localhost:27017/shopnex` | Yes |
| `REDIS_HOST` | Hostname of the Redis caching instance | `localhost` | Yes |
| `REDIS_PORT` | Port of the Redis instance | `6379` | Yes |
| `REDIS_PASSWORD` | Password for Redis authentication (optional) | `""` | No |
| `JWT_SECRET` | Secret key used for signing HS256 authentication tokens | `secret-key-32chars` | Yes |
| `JWT_EXPIRES_IN` | Duration before JWT access tokens expire | `1d` | Yes |
| `CORS_ORIGIN` | Allowed CORS origins (comma-separated or wildcard) | `*` | No |

---

## 📜 Available Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Boots development server with hot module reloading (`tsx watch`) |
| `npm run build` | Compiles TypeScript source to `./dist` with zero errors |
| `npm start` | Runs the compiled production server (`node dist/server.js`) |
| `npm test` | Runs the entire self-contained Jest test suite |
| `npm run test:watch` | Runs test runner in interactive watch mode |
| `npm run test:coverage` | Enforces the 70%+ branch, line, and function coverage gate |
| `npm run lint` | Analyzes code for ESLint rule violations (0 warnings allowed) |
| `npm run lint:fix` | Automatically corrects fixable linting issues |
| `npm run format` | Enforces Prettier code styling across all TypeScript files |
| `npm run format:check` | Verifies code formatting compliance in CI |
| `npm run typecheck` | Validates TypeScript types statically with `tsc --noEmit` |
| `npm run audit:deps` | Performs high-severity vulnerability audit on dependencies |

---

## 📚 API Endpoints & Modules

Interactive Swagger documentation is mounted at `/api/docs` and exported in OpenAPI 3.0 format at `docs/openapi.yaml`.

### Core Routes:
- **Authentication**: `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `GET /api/v1/auth/me`
- **Users**: `GET /api/v1/users`, `GET /api/v1/users/:id`, `PATCH /api/v1/users/:id`
- **Products**: `GET /api/v1/products`, `POST /api/v1/products`, `GET /api/v1/products/:id`, `PATCH /api/v1/products/:id`, `DELETE /api/v1/products/:id`
- **Categories**: `GET /api/v1/categories`, `POST /api/v1/categories`, `GET /api/v1/categories/:id`
- **Cart**: `GET /api/v1/cart`, `POST /api/v1/cart/items`, `DELETE /api/v1/cart/items/:id`, `DELETE /api/v1/cart`
- **Orders**: `POST /api/v1/orders`, `GET /api/v1/orders`, `GET /api/v1/orders/:id`, `PATCH /api/v1/orders/:id/status`
- **Coupons**: `POST /api/v1/coupons`, `GET /api/v1/coupons`, `POST /api/v1/coupons/apply`
- **Cache Management**: `GET /api/v1/cache/stats`, `DELETE /api/v1/cache/flush`
- **Health**: `GET /api/v1/health`

---

## 🛡️ Security & Enterprise Standards

1. **Zero Hardcoded Secrets**: Scanned and verified; uses `.env` runtime injection.
2. **Boundary Validation**: 100% of routes strictly validated using Zod schemas.
3. **Structured JSON Logging**: Request ID correlation attached to all logs.
4. **Clean Layered Architecture**: Decoupled HTTP transport, controllers, services, repositories, and models.
5. **No Files > 300 LOC**: Controllers strictly capped under 200 LOC, routes under 100 LOC.
6. **Code + Test Pairing Mandate**: Every feature arrives paired with its automated test suite in git history.
