import type { NextConfig } from "next";

const ignoreBuildTypeErrors =
  (process.env.NEXT_BUILD_IGNORE_TYPE_ERRORS ?? "true").toLowerCase() !== "false";

const nextConfig: NextConfig = {
  typedRoutes: true,
  compress: true,
  poweredByHeader: false,
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 30
  },
  typescript: {
    ignoreBuildErrors: ignoreBuildTypeErrors
  },
  async headers() {
    return [
      {
        source: "/:path*.:ext(js|css|woff2|png|jpg|jpeg|gif|webp|avif|ico)",
        headers: [
          {
            key: "Cache-Control",
            value: "public, max-age=31536000, immutable"
          }
        ]
      }
    ];
  },
  serverExternalPackages: [
    "@napi-rs/canvas",
    "tesseract.js",
    "7zip-bin",
    "puppeteer-core",
    "puppeteer-extra",
    "puppeteer-extra-plugin-stealth"
  ]
};

export default nextConfig;
