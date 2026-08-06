import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-metadata";
import { SETORES, UFS } from "@/lib/seo-licitacoes";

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
  "/ferramentas/recebimento",
  "/ferramentas/lances",
  "/monitoring",
  "/analyses",
  "/opportunities",
  "/home",
  "/licitacoes"
];

export default function sitemap(): MetadataRoute.Sitemap {
  const lastModified = new Date();

  const baseEntries: MetadataRoute.Sitemap = publicRoutes.map((route) => ({
    url: route === "/" ? SITE_URL : `${SITE_URL}${route}`,
    lastModified,
    changeFrequency: route === "/" ? "weekly" : "monthly",
    priority: route === "/" ? 1 : 0.7
  }));

  // SEO programático: uma página por estado.
  const ufEntries: MetadataRoute.Sitemap = UFS.map((uf) => ({
    url: `${SITE_URL}/licitacoes/${uf.sigla.toLowerCase()}`,
    lastModified,
    changeFrequency: "daily",
    priority: 0.8
  }));

  // SEO programático: uma página por setor.
  const setorEntries: MetadataRoute.Sitemap = SETORES.map((setor) => ({
    url: `${SITE_URL}/licitacoes/setor/${setor.slug}`,
    lastModified,
    changeFrequency: "daily",
    priority: 0.8
  }));

  return [...baseEntries, ...ufEntries, ...setorEntries];
}
