FROM node:20-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl ca-certificates \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM base AS builder
ENV ALLOW_BUILD_WITHOUT_DATABASE_URL=true
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN unset PRISMA_GENERATE_NO_ENGINE \
  && PRISMA_CLIENT_ENGINE_TYPE=library npx prisma generate \
  && npm run build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=builder /app ./
EXPOSE 3000
CMD ["node", "scripts/railway-start.mjs"]
