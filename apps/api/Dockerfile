# Build context: repository root (Railway dockerfilePath = apps/api/Dockerfile)

# ── Base: Node 24 + pnpm via corepack (version from root package.json) ──
FROM node:24-alpine AS base
ENV PNPM_HOME=/pnpm
ENV PATH=$PNPM_HOME:$PATH
RUN corepack enable
WORKDIR /repo

# ── Stage 1: Build ──────────────────────────────────────────────────────
FROM base AS builder
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch --frozen-lockfile
COPY packages/core/ packages/core/
COPY packages/emails/ packages/emails/
COPY apps/api/ apps/api/
RUN pnpm install --offline --frozen-lockfile --filter api...
RUN pnpm --filter @tempo/core build
RUN pnpm --filter @tempo/emails build
RUN pnpm --filter api build
# Slim, self-contained production node_modules for the api package
RUN pnpm --filter api deploy --prod --legacy /prod/api

# ── Stage 2: Production ─────────────────────────────────────────────────
FROM node:24-alpine AS production
WORKDIR /app
ENV NODE_ENV=production

COPY --from=builder /prod/api/package.json ./package.json
COPY --from=builder /prod/api/node_modules ./node_modules
COPY --from=builder /repo/apps/api/dist ./dist

EXPOSE 3005

CMD ["node", "dist/main"]
