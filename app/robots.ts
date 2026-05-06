import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-metadata";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/politica-de-privacidade", "/termos-de-uso", "/pricing", "/contato"],
      disallow: [
        "/dashboard",
        "/admin",
        "/api",
        "/account",
        "/analyses",
        "/opportunities",
        "/reports",
        "/monitoring"
      ]
    },
    sitemap: `${SITE_URL}/sitemap.xml`
  };
}
