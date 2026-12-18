# syntax=docker/dockerfile:1

FROM node:20-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update && apt-get install -y --no-install-recommends \
    openssl \
    ca-certificates \
    curl \
  && rm -rf /var/lib/apt/lists/*

# ----------------------------------------------------------------------------
# Stage 1: Install dependencies (with build tools for native modules if needed)
# ----------------------------------------------------------------------------
FROM base AS deps
RUN apt-get update && apt-get install -y --no-install-recommends \
    python3 \
    make \
    g++ \
  && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./
RUN npm install --no-audit --no-fund

# ----------------------------------------------------------------------------
# Stage 2: Build Next.js standalone app & generate Prisma Client
# ----------------------------------------------------------------------------
FROM deps AS builder
ARG NEXTAUTH_URL=http://localhost:3000
ARG NEXT_PUBLIC_APP_URL=http://localhost:3000
ARG NEXT_PUBLIC_APP_NAME=CloudConsole
ARG ALLOWED_ORIGINS=

ENV NEXTAUTH_URL=$NEXTAUTH_URL
ENV NEXT_PUBLIC_APP_URL=$NEXT_PUBLIC_APP_URL
ENV NEXT_PUBLIC_APP_NAME=$NEXT_PUBLIC_APP_NAME
ENV ALLOWED_ORIGINS=$ALLOWED_ORIGINS

COPY . .
RUN npx prisma generate
RUN npm run build

# ----------------------------------------------------------------------------
# Target: app (Next.js standalone web server)
# ----------------------------------------------------------------------------
FROM base AS app
ENV NODE_ENV=production
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs

# Ensure uploads directory exists and is writable by non-root user
RUN mkdir -p /app/uploads/tickets && chown -R nextjs:nodejs /app/uploads

# Copy Next.js standalone bundle & static assets
COPY --from=builder --chown=nextjs:nodejs /app/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/.next/static ./.next/static
# Ensure public folder is copied if present; standalone already includes traced server files
RUN mkdir -p /app/public

USER nextjs
EXPOSE 3000

CMD ["node", "server.js"]

# ----------------------------------------------------------------------------
# Target: worker (Background BullMQ worker, cron scheduler, Prisma CLI)
# ----------------------------------------------------------------------------
FROM base AS worker
ENV NODE_ENV=production

RUN groupadd --system --gid 1001 nodejs \
  && useradd --system --uid 1001 --gid nodejs nextjs

COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/tsconfig.json ./tsconfig.json
COPY --from=builder /app/node_modules ./node_modules
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/src ./src
COPY --from=builder /app/scripts ./scripts

RUN mkdir -p /app/uploads/tickets && chown -R nextjs:nodejs /app/uploads

USER nextjs

CMD ["npm", "run", "worker"]
