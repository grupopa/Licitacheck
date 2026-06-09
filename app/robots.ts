import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      {
        userAgent: "Googlebot",
        allow: "/",
        disallow: ["/admin", "/api", "/account", "/cloud-session"],
      },
      {
        userAgent: "*",
        allow: ["/", "/politica-de-privacidade", "/termos-de-uso", "/pricing", "/ai-lab-report"],
        disallow: ["/admin", "/api", "/account", "/cloud-session", "/inicio"],
      },
    ],
    sitemap: `${SITE_URL}/sitemap.xml`,
  };
}
