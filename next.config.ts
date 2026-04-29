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
    "puppeteer-extra-plugin-stealth",
    // Prevent Next.js from bundling heavy server-only libs into the server bundle,
    // reducing cold start time and memory usage.
    "pdfjs-dist",
    "mammoth"
  ],
  experimental: {
    // Enables per-import tree-shaking for icon and UI component libraries,
    // reducing client bundle size significantly.
    optimizePackageImports: [
      "lucide-react",
      "@radix-ui/react-dialog",
      "@radix-ui/react-label",
      "@radix-ui/react-progress",
      "@radix-ui/react-scroll-area",
      "@radix-ui/react-select",
      "@radix-ui/react-separator",
      "@radix-ui/react-slot",
      "@radix-ui/react-tabs"
    ]
  }
};

export default nextConfig;
