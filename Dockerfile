# ==============================================================================
# Multi-stage Production Dockerfile for ShopNex API
# ==============================================================================

# ─── Stage 1: Base image ──────────────────────────────────────────────────────
FROM node:24-alpine AS base
WORKDIR /app
RUN apk add --no-cache libc6-compat

# ─── Stage 2: Dependencies ───────────────────────────────────────────────────
FROM base AS dependencies
COPY package*.json ./
RUN npm ci

# ─── Stage 3: Builder ────────────────────────────────────────────────────────
FROM base AS builder
COPY --from=dependencies /app/node_modules ./node_modules
COPY . .
RUN npm run build
RUN npm prune --production

# ─── Stage 4: Production runner (Non-root user) ───────────────────────────────
FROM node:24-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

# Use existing unprivileged 'node' user for security compliance
USER node

# Copy production artifacts with correct ownership
COPY --chown=node:node --from=builder /app/package*.json ./
COPY --chown=node:node --from=builder /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/dist ./dist

EXPOSE 3000

# Liveness only: a database outage must not mark every container unhealthy.
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO /dev/null "http://127.0.0.1:${PORT}/health" || exit 1

CMD ["node", "dist/server.js"]
