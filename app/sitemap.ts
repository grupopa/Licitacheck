import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-metadata";

const publicRoutes = [
  "/",
  "/login",
  "/register",
  "/politica-de-privacidade",
  "/politica-de-cookies",
  "/termos-de-uso",
  "/pricing",
  "/contato",
  "/radar",
  "/radar/detalhe",
  "/mapa",
  "/agenda",
  "/ferramentas",
  "/ferramentas/habilitacao",
  "/ferramentas/homologados",
  "/ferramentas/precificacao",
  "/ferramentas/certidoes-tcu",
  "/ferramentas/propostas",
  "/monitoring",
  "/analyses",
  "/opportunities",
  "/home"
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
