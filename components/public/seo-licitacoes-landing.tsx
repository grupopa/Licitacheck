import type { Route } from "next";
import Link from "next/link";
import { Building2, FileText, Landmark, TrendingUp } from "lucide-react";

import { SiteFooter } from "@/components/public/site-footer";
import { SiteHeader } from "@/components/public/site-header";
import type { SeoOpportunityStats } from "@/server/services/radar/seo-opportunity-stats";

type Breadcrumb = { label: string; href: string };

type FaqItem = { question: string; answer: string };

export type SeoLandingProps = {
  h1: string;
  intro: string;
  stats: SeoOpportunityStats;
  breadcrumbs: Breadcrumb[];
  faqs: FaqItem[];
  /** Links relacionados (outras UFs ou setores) para interligar as páginas. */
  relatedLinks?: { label: string; href: string }[];
  relatedTitle?: string;
};

function formatCurrency(value: number): string {
  if (!value) return "—";
  return value.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0
  });
}

function formatNumber(value: number): string {
  return value.toLocaleString("pt-BR");
}

export function SeoLicitacoesLanding({
  h1,
  intro,
  stats,
  breadcrumbs,
  faqs,
  relatedLinks,
  relatedTitle
}: SeoLandingProps) {
  const hasData = stats.total > 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-200">
      <SiteHeader />

      <main>
        <section className="px-4 py-12 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-5xl">
            {/* Breadcrumbs */}
            <nav aria-label="Trilha de navegação" className="mb-6">
              <ol className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
                {breadcrumbs.map((bc, index) => (
                  <li key={bc.href} className="flex items-center gap-1.5">
                    {index > 0 && <span aria-hidden>/</span>}
                    {index === breadcrumbs.length - 1 ? (
                      <span className="text-slate-300">{bc.label}</span>
                    ) : (
                      <Link href={bc.href as Route} className="hover:text-slate-200">
                        {bc.label}
                      </Link>
                    )}
                  </li>
                ))}
              </ol>
            </nav>

            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">
              Licitações públicas
            </p>
            <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">{h1}</h1>
            <p className="mt-4 max-w-3xl text-base leading-relaxed text-slate-300">{intro}</p>

            {/* Stats */}
            <div className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <StatTile
                icon={FileText}
                label="Oportunidades abertas"
                value={hasData ? formatNumber(stats.total) : "Atualizando"}
              />
              <StatTile
                icon={TrendingUp}
                label="Valor estimado (amostra)"
                value={hasData ? formatCurrency(stats.valorTotalEstimado) : "—"}
              />
              <StatTile
                icon={Landmark}
                label="Órgãos ativos"
                value={hasData ? formatNumber(stats.principaisOrgaos.length) : "—"}
              />
              <StatTile
                icon={Building2}
                label="Modalidades"
                value={hasData ? formatNumber(stats.principaisModalidades.length) : "—"}
              />
            </div>

            {/* Principais órgãos */}
            {stats.principaisOrgaos.length > 0 && (
              <div className="mt-8">
                <h2 className="text-lg font-semibold text-white">Principais órgãos</h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {stats.principaisOrgaos.map((orgao) => (
                    <li
                      key={orgao}
                      className="rounded-full border border-white/10 bg-background/[0.04] px-3 py-1 text-xs text-slate-300"
                    >
                      {orgao}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* CTA */}
            <div className="mt-10 rounded-2xl border border-amber-400/20 bg-amber-400/[0.06] p-6">
              <h2 className="text-lg font-semibold text-white">
                Receba estas licitações automaticamente
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                O LicitaCheck monitora o PNCP e portais de compras e envia alertas dos editais
                que combinam com o seu perfil. Análise de edital, habilitação e precificação em um só lugar.
              </p>
              <div className="mt-4 flex flex-wrap gap-3">
                <Link
                  href={"/register" as Route}
                  className="rounded-lg bg-amber-400 px-4 py-2 text-sm font-semibold text-foreground transition-colors hover:bg-amber-300"
                >
                  Começar grátis
                </Link>
                <Link
                  href={"/radar" as Route}
                  className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-slate-200 transition-colors hover:bg-muted/5"
                >
                  Ver o Radar
                </Link>
              </div>
            </div>

            {/* Related links */}
            {relatedLinks && relatedLinks.length > 0 && (
              <div className="mt-10">
                <h2 className="text-lg font-semibold text-white">{relatedTitle ?? "Veja também"}</h2>
                <ul className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {relatedLinks.map((link) => (
                    <li key={link.href}>
                      <Link
                        href={link.href as Route}
                        className="block rounded-lg border border-white/10 bg-muted/[0.03] px-3 py-2 text-sm text-slate-300 transition-colors hover:border-white/20 hover:bg-muted/[0.06]"
                      >
                        {link.label}
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* FAQ */}
            {faqs.length > 0 && (
              <div className="mt-12">
                <h2 className="text-xl font-semibold text-white">Perguntas frequentes</h2>
                <div className="mt-4 space-y-4">
                  {faqs.map((faq) => (
                    <div
                      key={faq.question}
                      className="rounded-xl border border-white/10 bg-muted/[0.03] p-4"
                    >
                      <h3 className="text-sm font-semibold text-slate-100">{faq.question}</h3>
                      <p className="mt-2 text-sm leading-relaxed text-slate-400">{faq.answer}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

function StatTile({
  icon: Icon,
  label,
  value
}: {
  icon: typeof FileText;
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-muted/[0.03] p-4">
      <Icon className="h-5 w-5 text-amber-400" />
      <p className="mt-3 text-2xl font-bold text-white">{value}</p>
      <p className="mt-1 text-xs text-slate-400">{label}</p>
    </div>
  );
}
