import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { SeoLicitacoesLanding } from "@/components/public/seo-licitacoes-landing";
import { SITE_URL } from "@/lib/site-metadata";
import {
  UFS,
  SETORES,
  gerarSeoUf,
  gerarFaqsUf
} from "@/lib/seo-licitacoes";
import { getSeoOpportunityStats } from "@/server/services/radar/seo-opportunity-stats";

// ISR: revalida a cada 6 horas. Páginas cacheadas, rápidas, e uma falha
// momentânea do AI Lab não derruba cada request.
export const revalidate = 21600;
// Lista fixa e conhecida (27 UFs). Qualquer rota fora dela retorna 404 real
// do framework — evita indexação de URLs lixo (/licitacoes/zz).
export const dynamicParams = false;

function findUf(sigla: string) {
  const normalized = sigla.trim().toUpperCase();
  return UFS.find((uf) => uf.sigla === normalized) ?? null;
}

export function generateStaticParams() {
  return UFS.map((uf) => ({ uf: uf.sigla.toLowerCase() }));
}

export async function generateMetadata({
  params
}: {
  params: Promise<{ uf: string }>;
}): Promise<Metadata> {
  const { uf: ufParam } = await params;
  const uf = findUf(ufParam);
  if (!uf) {
    return { title: "Licitações por estado — LicitaCheck" };
  }

  const meta = gerarSeoUf(uf);
  const canonical = `${SITE_URL}/licitacoes/${uf.sigla.toLowerCase()}`;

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

export default async function LicitacoesUfPage({
  params
}: {
  params: Promise<{ uf: string }>;
}) {
  const { uf: ufParam } = await params;
  const uf = findUf(ufParam);
  if (!uf) {
    notFound();
  }

  const stats = await getSeoOpportunityStats({ uf: uf.sigla });
  const meta = gerarSeoUf(uf);
  const faqs = gerarFaqsUf(uf);

  // Links relacionados: setores + algumas outras UFs, para interligar as páginas.
  const relatedLinks = [
    ...SETORES.slice(0, 6).map((setor) => ({
      label: `${setor.icone} ${setor.nome}`,
      href: `/licitacoes/setor/${setor.slug}`
    })),
    ...UFS.filter((other) => other.sigla !== uf.sigla)
      .slice(0, 6)
      .map((other) => ({
        label: `Licitações em ${other.nome}`,
        href: `/licitacoes/${other.sigla.toLowerCase()}`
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
      relatedTitle="Explore por setor e outros estados"
    />
  );
}
