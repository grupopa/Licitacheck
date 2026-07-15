import type { NextConfig } from "next";

import { getSecurityHeaderEntries } from "./lib/security/http-security";

const ignoreBuildTypeErrors =
  (process.env.NEXT_BUILD_IGNORE_TYPE_ERRORS ?? "false").toLowerCase() === "true";
const isProduction =
  process.env.NODE_ENV === "production" && process.env.ALLOW_INSECURE_HTTP !== "true";
const defaultMaxUploadFileSizeBytes = 25 * 1024 * 1024;
const defaultMaxUploadFilesPerRequest = 5;
const configuredMaxUploadFileSizeBytes = Number(
  process.env.MAX_UPLOAD_FILE_SIZE_BYTES ?? defaultMaxUploadFileSizeBytes
);
const configuredMaxUploadFilesPerRequest = Number(
  process.env.MAX_UPLOAD_FILES_PER_REQUEST ?? defaultMaxUploadFilesPerRequest
);
const uploadProxyClientMaxBodySize = Math.ceil(
  (Number.isFinite(configuredMaxUploadFileSizeBytes)
    ? configuredMaxUploadFileSizeBytes
    : defaultMaxUploadFileSizeBytes) *
    (Number.isFinite(configuredMaxUploadFilesPerRequest)
      ? configuredMaxUploadFilesPerRequest
      : defaultMaxUploadFilesPerRequest) *
    1.1
);
const configuredBuildWorkers = Number(process.env.NEXT_BUILD_WORKERS ?? 4);
const buildWorkerCount =
  Number.isFinite(configuredBuildWorkers) && configuredBuildWorkers > 0
    ? Math.floor(configuredBuildWorkers)
    : 4;

const nextConfig: NextConfig = {
  typedRoutes: true,
  compress: true,
  poweredByHeader: false,
  allowedDevOrigins: ["192.168.0.68"],
  webpack: (config, { isServer }) => {
    if (!isServer) {
      config.resolve = config.resolve ?? {};
      config.resolve.fallback = {
        ...(config.resolve.fallback ?? {}),
        crypto: false,
      };
    }
    return config;
  },
  images: {
    formats: ["image/avif", "image/webp"],
    qualities: [75, 100],
    minimumCacheTTL: 60 * 60 * 24 * 30,
    // Limit concurrent image optimization workers to reduce memory pressure
    // on Railway's single-container deployment.
    dangerouslyAllowSVG: false,
    contentDispositionType: "attachment",
    contentSecurityPolicy: "default-src 'none'; script-src 'none'; sandbox;"
  },
  typescript: {
    ignoreBuildErrors: ignoreBuildTypeErrors
  },
  async redirects() {
    return [
      {
        source: "/privacidade",
        destination: "/politica-de-privacidade",
        permanent: true
      },
      {
        source: "/proposals",
        destination: "/ferramentas/propostas",
        permanent: true
      },
      {
        source: "/termos",
        destination: "/termos-de-uso",
        permanent: true
      },
      {
        source: "/dashboard",
        destination: "/inicio",
        permanent: true
      }
    ];
  },
  async headers() {
    return [
      // Immutable cache for hashed static assets (JS, CSS, fonts, images).
      {
        source: "/:path*.:ext(js|css|woff2|png|jpg|jpeg|gif|webp|avif|ico|svg)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable"
          }
        ]
      },
      // Prevent search engines from indexing API endpoints.
      {
        source: "/api/:path*",
        headers: [
          {
            key: "X-Robots-Tag",
            value: "noindex, nofollow"
          }
        ]
      },
      // Short-lived cache for API routes that are safe to cache at the CDN edge.
      // Individual routes can override with their own Cache-Control headers.
      {
        source: "/api/locations/:path*",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=3600, stale-while-revalidate=86400"
          }
        ]
      },
      // Security headers applied to all routes.
      // CSP is intentionally excluded here — it is set per-request with a
      // unique nonce by middleware.ts, which also applies the remaining headers.
      // This entry acts as a static fallback for routes that bypass the middleware
      // (e.g. _next/static assets matched by the exclusion pattern).
      {
        source: "/:path*",
        headers: getSecurityHeaderEntries(isProduction).filter(
          (h) => h.key !== "Content-Security-Policy"
        )
      }
    ];
  },
  serverExternalPackages: [
    "@whiskeysockets/baileys",
    "@napi-rs/canvas",
    "tesseract.js",
    "7zip-bin",
    "puppeteer-core",
    "puppeteer-extra",
    "puppeteer-extra-plugin-stealth",
    "mammoth"
  ],
  productionBrowserSourceMaps: false,
  experimental: {
    cpus: buildWorkerCount,
    proxyClientMaxBodySize: uploadProxyClientMaxBodySize,
    optimizePackageImports: ["lucide-react", "date-fns", "recharts"]
  }
};

// Standalone output reduces the Docker image size by ~70% on Railway/GCP deploys.
// It produces a minimal server folder with only the files needed at runtime.
if (process.env.NEXT_OUTPUT_STANDALONE === "true" || process.env.NODE_ENV === "production") {
  nextConfig.output = "standalone";
}

// Bundle analyzer — only active when ANALYZE=true is set locally.
// Usage: ANALYZE=true npm run build
// Never runs in production (Railway does not set ANALYZE).
async function buildConfig(): Promise<NextConfig> {
  if (process.env.ANALYZE === "true") {
    const withBundleAnalyzer = (await import("@next/bundle-analyzer")).default({
      enabled: true,
      openAnalyzer: false
    });
    return withBundleAnalyzer(nextConfig);
  }

  return nextConfig;
}

export default buildConfig();
