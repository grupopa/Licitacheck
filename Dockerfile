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
ARG ALLOW_INSECURE_HTTP=false
ENV ALLOW_INSECURE_HTTP=${ALLOW_INSECURE_HTTP}
ENV ALLOW_BUILD_WITHOUT_DATABASE_URL=true
ENV DATABASE_URL=postgresql://build:build@localhost:5432/build?schema=public
ENV NEXT_BUILD_IGNORE_TYPE_ERRORS=true
COPY --from=deps /app/node_modules ./node_modules
COPY . .
RUN unset PRISMA_GENERATE_NO_ENGINE \
  && PRISMA_CLIENT_ENGINE_TYPE=library npx prisma generate \
  && npm run build

FROM base AS runner
ENV NODE_ENV=production
# Only copy node_modules from standalone output (already bundled by Next.js)
COPY --chown=node:node --from=builder /app/.next/standalone/node_modules ./node_modules
COPY --chown=node:node --from=builder /app/.next ./.next
COPY --chown=node:node --from=builder /app/public ./public
COPY --chown=node:node --from=builder /app/.next/static ./.next/standalone/.next/static
COPY --chown=node:node --from=builder /app/public ./.next/standalone/public
# Copy Prisma generated client and engine from builder (runtime prisma generate uses npx which downloads wrong version)
COPY --chown=node:node --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --chown=node:node --from=builder /app/node_modules/@prisma ./node_modules/@prisma
COPY --chown=node:node --from=builder /app/prisma ./prisma
COPY --chown=node:node --from=builder /app/package.json ./package.json
COPY --chown=node:node --from=builder /app/next.config.ts ./next.config.ts
COPY --chown=node:node --from=builder /app/scripts ./scripts
# Note: server/, lib/, src/, types/, tsconfig.json, baileys-service.ts removed
# as they're only needed at build time, not runtime (Next.js standalone bundles them)
RUN mkdir -p /data /app/data && chown node:node /data /app/data
# Install prisma CLI for runtime migrations (as root before USER node, then chown)
# Remove @prisma/config from standalone (v7 needs 'effect' which isn't bundled)
# Prisma 6.x bundles config internally
RUN rm -rf /app/node_modules/@prisma/config \
  && npm install --no-audit --no-fund --save-exact prisma@6.19.3 \
  && chown -R node:node /app/node_modules
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:3000/api/health').then(r=>{if(!r.ok)throw r.status}).catch(()=>process.exit(1))"
CMD ["node", "scripts/start.mjs"]
