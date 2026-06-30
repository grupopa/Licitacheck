FROM node:20-bookworm-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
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
COPY --chown=node:node --from=deps /app/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/.next ./.next
COPY --chown=node:node --from=builder /app/public ./public
# The standalone server (.next/standalone/server.js) does process.chdir(__dirname)
# and resolves static assets relative to its own folder. Copy static + public into
# the standalone directory so /_next/static/* and public assets are served (not 404).
COPY --chown=node:node --from=builder /app/.next/static ./.next/standalone/.next/static
COPY --chown=node:node --from=builder /app/public ./.next/standalone/public
COPY --chown=node:node --from=builder /app/prisma ./prisma
COPY --chown=node:node --from=builder /app/scripts ./scripts
COPY --chown=node:node --from=builder /app/package.json ./package.json
COPY --chown=node:node --from=builder /app/next.config.ts ./next.config.ts
COPY --chown=node:node --from=builder /app/server ./server
COPY --chown=node:node --from=builder /app/baileys-service.ts ./baileys-service.ts
COPY --chown=node:node --from=builder /app/lib ./lib
COPY --chown=node:node --from=builder /app/src ./src
COPY --chown=node:node --from=builder /app/types ./types
COPY --chown=node:node --from=builder /app/tsconfig.json ./tsconfig.json
# Pre-create /data directory for Cloud Storage FUSE mount or local ephemeral storage.
# Cloud Run mounts Cloud SQL Unix sockets at /cloudsql automatically.
RUN mkdir -p /data /cloudsql && chown node:node /data /cloudsql
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>{if(!r.ok)throw r.status}).catch(()=>process.exit(1))"
CMD ["node", "scripts/cloud-run-start.mjs"]
