import type { Metadata, Route } from "next";
import Link from "next/link";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { SITE_URL } from "@/lib/site-metadata";
import { solucoesPublicas } from "@/lib/solucoes-publicas";

export const metadata: Metadata = {
  title: "Soluções para licitações públicas",
  description: "Conheça os recursos do LicitaCheck para buscar editais, analisar documentos e organizar propostas.",
  alternates: { canonical: `${SITE_URL}/solucoes` }
};

export default function SolucoesPage() {
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <SiteHeader />
      <main className="mx-auto max-w-5xl px-6 py-16">
        <h1 className="text-4xl font-bold">Soluções do LicitaCheck</h1>
        <p className="mt-4 max-w-3xl text-lg text-slate-300">Conheça as etapas da operação de licitações que a plataforma apoia.</p>
        <ul className="mt-8 grid gap-4 sm:grid-cols-2">
          {solucoesPublicas.map((solucao) => (
            <li key={solucao.slug}>
              <Link href={`/solucoes/${solucao.slug}` as Route} className="block h-full rounded-xl border border-white/20 p-5 hover:border-amber-400">
                <h2 className="text-xl font-semibold text-amber-400">{solucao.title}</h2>
                <p className="mt-3 text-slate-300">{solucao.description}</p>
              </Link>
            </li>
          ))}
        </ul>
      </main>
      <SiteFooter />
    </div>
  );
}
