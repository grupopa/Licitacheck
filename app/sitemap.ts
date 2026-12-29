import { solucoesPublicas } from "@/lib/solucoes-publicas";
import type { MetadataRoute } from "next";

import { SITE_URL } from "@/lib/site-metadata";
import { SETORES, UFS } from "@/lib/seo-licitacoes";

const publicRoutes = [
  "/",
  "/politica-de-privacidade",
  "/politica-de-cookies",
  "/termos-de-uso",
  "/privacidade-extensao",
  "/pricing",
  "/contato",
  "/licitacoes",
  "/solucoes"
];

export default function sitemap(): MetadataRoute.Sitemap {

  const baseEntries: MetadataRoute.Sitemap = publicRoutes.map((route) => ({
    url: route === "/" ? SITE_URL : `${SITE_URL}${route}`,
    changeFrequency: route === "/" ? "weekly" : "monthly",
    priority: route === "/" ? 1 : 0.7
  }));

  // SEO programático: uma página por estado.
  const ufEntries: MetadataRoute.Sitemap = UFS.map((uf) => ({
    url: `${SITE_URL}/licitacoes/${uf.sigla.toLowerCase()}`,
    changeFrequency: "daily",
    priority: 0.8
  }));

  // SEO programático: uma página por setor.
  const setorEntries: MetadataRoute.Sitemap = SETORES.map((setor) => ({
    url: `${SITE_URL}/licitacoes/setor/${setor.slug}`,
    changeFrequency: "daily",
    priority: 0.8
  }));

  const solucaoEntries: MetadataRoute.Sitemap = solucoesPublicas.map(({ slug }) => ({
    url: `${SITE_URL}/solucoes/${slug}`,
    changeFrequency: "monthly",
    priority: 0.7
  }));

  return [...baseEntries, ...ufEntries, ...setorEntries, ...solucaoEntries];
}

