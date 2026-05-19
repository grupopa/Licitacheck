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
# Copy only production dependencies and built output — excludes devDependencies source files.
COPY --from=deps /app/node_modules ./node_modules
COPY --from=builder /app/.next ./.next
COPY --from=builder /app/public ./public
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/scripts ./scripts
COPY --from=builder /app/package.json ./package.json
COPY --from=builder /app/next.config.ts ./next.config.ts
# Keep App Router source tree available in runtime to avoid route resolution
# gaps in some Turbopack/NFT edge cases on Railway.
COPY --from=builder /app/app ./app
# Source directories required by tsx scripts called from railway-start.mjs at runtime.
COPY --from=builder /app/server ./server
COPY --from=builder /app/lib ./lib
COPY --from=builder /app/src ./src
COPY --from=builder /app/types ./types
COPY --from=builder /app/tsconfig.json ./tsconfig.json
# Pre-create /data. Railway mounts the persistent volume at runtime, after this
# layer is built, so ownership set here cannot be relied on for mounted paths.
# SECURITY NOTE: Container runs as root because Railway volume mounts happen
# after image build, making USER node + chown ineffective for /data. If Railway
# adds support for runtime user mapping, restore USER node here.
RUN mkdir -p /data
EXPOSE 3000
CMD ["node", "scripts/railway-start.mjs"]
