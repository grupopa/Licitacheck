FROM node:20-bookworm-slim AS base
WORKDIR /app
ARG NEXT_BUILD_IGNORE_TYPE_ERRORS=false
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_BUILD_IGNORE_TYPE_ERRORS=${NEXT_BUILD_IGNORE_TYPE_ERRORS}
ENV PUPPETEER_SKIP_CHROMIUM_DOWNLOAD=true
ENV PUPPETEER_EXECUTABLE_PATH=/usr/bin/chromium
RUN apt-get update \
  && apt-get install -y --no-install-recommends \
    openssl ca-certificates \
    chromium \
    poppler-utils \
    fonts-liberation \
    fonts-noto-color-emoji \
    libatk-bridge2.0-0 libatk1.0-0 libcups2 libdbus-1-3 \
    libdrm2 libgbm1 libgtk-3-0 libnspr4 libnss3 libx11-xcb1 \
    libxcomposite1 libxdamage1 libxfixes3 libxkbcommon0 libxrandr2 \
    xdg-utils \
  && rm -rf /var/lib/apt/lists/*

FROM base AS deps
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund --legacy-peer-deps

FROM base AS builder
ENV ALLOW_BUILD_WITHOUT_DATABASE_URL=true
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build?schema=public
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN unset PRISMA_GENERATE_NO_ENGINE \
  && PRISMA_CLIENT_ENGINE_TYPE=library npx prisma generate \
  && npm run build

FROM base AS runner
ENV NODE_ENV=production
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
COPY --from=builder /app/server ./server
COPY --from=builder /app/baileys-service.ts ./baileys-service.ts
COPY --from=builder /app/lib ./lib
COPY --from=builder /app/src ./src
COPY --from=builder /app/types ./types
COPY --from=builder /app/tsconfig.json ./tsconfig.json
# Pre-create /data directory for Cloud Storage FUSE mount or local ephemeral storage.
# Cloud Run mounts Cloud SQL Unix sockets at /cloudsql automatically.
RUN mkdir -p /data /cloudsql && chown -R node:node /app /data /cloudsql
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>{if(!r.ok)throw r.status}).catch(()=>process.exit(1))"
CMD ["node", "scripts/cloud-run-start.mjs"]
