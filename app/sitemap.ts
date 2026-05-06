import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-metadata";

const publicRoutes = [
  "/",
  "/politica-de-privacidade",
  "/termos-de-uso",
  "/pricing",
  "/contato"
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  return publicRoutes.map((route) => ({
    url: route === "/" ? SITE_URL : `${SITE_URL}${route}`,
    lastModified,
    changeFrequency: route === "/" ? "weekly" : "monthly",
    priority: route === "/" ? 1 : 0.7
  }));
}
