import type { Metadata } from "next";
import type { Route } from "next";
import Link from "next/link";

import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import { SITE_URL } from "@/lib/site-metadata";
import { SETORES, UFS } from "@/lib/seo-licitacoes";

export const revalidate = 86400; // 24h ISR

export const metadata: Metadata = {
  title: "Licitações Públicas no Brasil — Editais Abertos por Estado e Setor",
  description:
    "Encontre licitações públicas abertas no Brasil. Navegue por estado ou setor de atuação. Editais de pregão, concorrência e dispensa monitorados do PNCP.",
  alternates: { canonical: `${SITE_URL}/licitacoes` }
};

export default function LicitacoesIndexPage() {
  return (
    <div className="min-h-screen bg-muted text-slate-200">
      <SiteHeader />
      <main>
        <section className="px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-5xl">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              Licitações públicas
            </p>
            <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">
              Licitações Públicas no Brasil
            </h1>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-300">
              Navegue por licitações abertas em todo o país. Escolha um estado ou um setor de
              atuação para ver editais, órgãos ativos e oportunidades monitoradas do PNCP e dos
              principais portais de compras.
            </p>

            <div className="mt-10">
              <h2 className="text-xl font-semibold text-white">Por estado</h2>
              <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {UFS.map((uf) => (
                  <li key={uf.sigla}>
                    <Link
                      href={`/licitacoes/${uf.sigla.toLowerCase()}` as Route}
                      className="block rounded-lg border border-white/10 bg-background/[0.03] px-3 py-2 text-sm text-slate-300 transition-colors hover:border-white/20 hover:bg-background/[0.06]"
                    >
                      {uf.nome} <span className="text-slate-500">({uf.sigla})</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-10">
              <h2 className="text-xl font-semibold text-white">Por setor</h2>
              <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {SETORES.map((setor) => (
                  <li key={setor.slug}>
                    <Link
                      href={`/licitacoes/setor/${setor.slug}` as Route}
                      className="block rounded-lg border border-white/10 bg-background/[0.03] px-3 py-2 text-sm text-slate-300 transition-colors hover:border-white/20 hover:bg-background/[0.06]"
                    >
                      <span aria-hidden className="mr-1">{setor.icone}</span>
                      {setor.nome}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
