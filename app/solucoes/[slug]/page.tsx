import type { Metadata, Route } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { SITE_URL } from "@/lib/site-metadata";
import { solucoesPublicas } from "@/lib/solucoes-publicas";

type Props = { params: Promise<{ slug: string }> };
export const dynamicParams = false;

export function generateStaticParams() {
  return solucoesPublicas.map(({ slug }) => ({ slug }));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const solucao = solucoesPublicas.find((item) => item.slug === slug);
  if (!solucao) return {};
  const url = `${SITE_URL}/solucoes/${slug}`;
  return {
    title: solucao.title,
    description: solucao.description,
    alternates: { canonical: url },
    openGraph: { title: solucao.title, description: solucao.description, url, type: "website", locale: "pt_BR" }
  };
}

export default async function SolucaoPage({ params }: Props) {
  const { slug } = await params;
  const solucao = solucoesPublicas.find((item) => item.slug === slug);
  if (!solucao) notFound();
  const data = {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: solucao.title,
    description: solucao.description,
    url: `${SITE_URL}/solucoes/${slug}`,
    about: { "@type": "SoftwareApplication", name: "LicitaCheck", url: SITE_URL }
  };
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <SiteHeader />
      <main className="mx-auto max-w-4xl px-6 py-16">
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />
        <nav aria-label="Navegação" className="text-sm text-slate-400">
          <Link href="/">Início</Link> / <Link href={"/solucoes" as Route}>Soluções</Link> / {solucao.title}
        </nav>
        <h1 className="mt-8 text-4xl font-bold sm:text-5xl">{solucao.title}</h1>
        <p className="mt-5 text-lg leading-8 text-slate-300">{solucao.intro}</p>
        <section className="mt-10">
          <h2 className="text-2xl font-semibold">Como usar na rotina</h2>
          <ol className="mt-4 list-decimal space-y-3 pl-6 text-slate-300">
            {solucao.points.map((point) => <li key={point}>{point}</li>)}
          </ol>
        </section>
        <section className="mt-10">
          <h2 className="text-2xl font-semibold">Para quem é útil</h2>
          <p className="mt-3 leading-7 text-slate-300">{solucao.audience}</p>
        </section>
        <Link href="/licitacoes" className="mt-10 inline-block rounded-lg bg-amber-400 px-5 py-3 font-semibold text-slate-950">Explorar licitações públicas</Link>
        <nav aria-label="Outras soluções" className="mt-12 border-t border-white/20 pt-6">
          <h2 className="text-xl font-semibold">Outras soluções</h2>
          <ul className="mt-3 space-y-2 text-amber-400">
            {solucoesPublicas.filter((item) => item.slug !== slug).map((item) => (
              <li key={item.slug}><Link href={`/solucoes/${item.slug}` as Route}>{item.title}</Link></li>
            ))}
          </ul>
        </nav>
      </main>
      <SiteFooter />
    </div>
  );
}
