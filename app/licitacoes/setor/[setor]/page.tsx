import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SeoLicitacoesLanding } from "@/components/public/seo-licitacoes-landing";
import { SITE_URL } from "@/lib/site-metadata";
import {
  UFS,
  SETORES,
  gerarSeoSetor,
  gerarFaqsSetor
} from "@/lib/seo-licitacoes";
import { getSeoOpportunityStats } from "@/server/services/radar/seo-opportunity-stats";

// ISR: revalida a cada 6 horas. Páginas cacheadas, rápidas, e uma falha
// momentânea do AI Lab não derruba cada request.
export const revalidate = 21600;
// Setores são uma lista fixa e conhecida — não permitir params dinâmicos.
// Qualquer slug fora de generateStaticParams vira 404 real (não 200 com corpo de erro).
export const dynamicParams = false;

function findSetor(slug: string) {
  const normalized = slug.trim().toLowerCase();
  return SETORES.find((setor) => setor.slug === normalized) ?? null;
}

export function generateStaticParams() {
  return SETORES.map((setor) => ({ setor: setor.slug }));
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ setor: string }>;
}): Promise<Metadata> {
  const { setor: setorParam } = await params;
  const setor = findSetor(setorParam);
  if (!setor) {
    return { title: "Licitações por setor — LicitaCheck" };
  }

  const meta = gerarSeoSetor(setor);
  const canonical = `${SITE_URL}/licitacoes/setor/${setor.slug}`;

  return {
    title: meta.title,
    description: meta.description,
    keywords: meta.keywords,
    alternates: { canonical },
    openGraph: {
      title: meta.ogTitle,
      description: meta.ogDescription,
      url: canonical,
      type: "website"
    }
  };
}

export default async function LicitacoesSetorPage({
  params
}: {
  params: Promise<{ setor: string }>;
}) {
  const { setor: setorParam } = await params;
  const setor = findSetor(setorParam);
  if (!setor) {
    notFound();
  }

  // A query usa o nome do setor como termo de busca semântica no AI Lab.
  const stats = await getSeoOpportunityStats({ query: setor.nome });
  const meta = gerarSeoSetor(setor);
  const faqs = gerarFaqsSetor(setor);

  // Links relacionados: outros setores + algumas UFs, para interligar as páginas.
  const relatedLinks = [
    ...SETORES.filter((other) => other.slug !== setor.slug)
      .slice(0, 6)
      .map((other) => ({
        label: `${other.icone} ${other.nome}`,
        href: `/licitacoes/setor/${other.slug}`
      })),
    ...UFS.slice(0, 6).map((uf) => ({
      label: `Licitações em ${uf.nome}`,
      href: `/licitacoes/${uf.sigla.toLowerCase()}`
    }))
  ];

  return (
    <SeoLicitacoesLanding
      h1={meta.h1}
      intro={meta.description}
      stats={stats}
      breadcrumbs={meta.breadcrumbs}
      faqs={faqs}
      relatedLinks={relatedLinks}
      relatedTitle="Explore outros setores e estados"
    />
  );
}
