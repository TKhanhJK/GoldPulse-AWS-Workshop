# 1. Base image
FROM node:20-alpine3.21 AS base
WORKDIR /app
RUN apk update && apk upgrade --no-cache && apk add --no-cache libc6-compat openssl

# 2. Dependencies
FROM base AS deps
WORKDIR /app

COPY package.json package-lock.json ./
COPY packages/types/package.json ./packages/types/
COPY packages/database/package.json ./packages/database/
COPY packages/crawler/package.json ./packages/crawler/
COPY apps/web/package.json ./apps/web/

RUN npm ci

# 3. Builder
FROM base AS builder
WORKDIR /app

ARG PRISMA_SCHEMA=schema.prisma
ENV DOCKER_BUILD=1
ENV NEXT_TELEMETRY_DISABLED=1

COPY --from=deps /app/node_modules ./node_modules
COPY . .

# Generate Prisma Client (hỗ trợ chọn schema.prisma cho SQLite hoặc schema.postgresql.prisma cho PostgreSQL)
ENV DATABASE_URL="file:./dev.db"
RUN npx --workspace=packages/database prisma generate --schema="prisma/${PRISMA_SCHEMA}"
RUN npm run build --workspace=packages/types
RUN npm run build --workspace=apps/web

# 4. Runner (Next.js Standalone - gọn nhẹ, chỉ chứa runtime artifacts)
FROM base AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"
ENV NEXT_TELEMETRY_DISABLED=1

RUN addgroup --system --gid 1001 nodejs \
  && adduser --system --uid 1001 nextjs

# Copy standalone bundle kèm static assets, public assets (images, sw.js) và Prisma schema/runtime
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/.next/static ./apps/web/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/web/public ./apps/web/public
COPY --from=builder --chown=nextjs:nodejs /app/packages/database/prisma ./packages/database/prisma

USER nextjs

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "apps/web/server.js"]
