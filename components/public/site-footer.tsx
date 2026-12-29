import type { Route } from "next";
import Link from "next/link";

import { LicitacheckLogo } from "@/components/public/brand-logo";
import {
  publicCompanyCnpj,
  publicCompanyName,
  publicContactEmail,
  publicWhatsappDisplay,
  publicWhatsappUrl
} from "@/lib/public-contact";

export function SiteFooter() {
  return (
    <footer className="border-t border-border/10 bg-slate-950">
      <div className="grid w-full gap-8 px-4 py-12 text-sm sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8">
        <div>
          <LicitacheckLogo
            tone="light"
            markClassName="h-9 w-9"
            wordmarkClassName="text-[1.9rem] sm:text-[2rem]"
          />
          <p className="mt-3 max-w-2xl leading-6 text-slate-400">
            Plataforma para busca e análise de editais, verificação de competidores por CNPJ,
            revisão documental e organização de indícios para decisão em licitações.
          </p>
          <div className="mt-5 space-y-1 leading-6 text-slate-300">
            <p className="font-semibold text-white">{publicCompanyName}</p>
            <p>CNPJ {publicCompanyCnpj}</p>
          </div>
        </div>

        <div className="grid gap-2 sm:grid-cols-2">
          {[
            { href: "/pricing", label: "Preços" },
            { href: "/solucoes", label: "Soluções" },
            { href: "/licitacoes", label: "Licitações públicas" },
            { href: "/login", label: "Entrar" },
            { href: "/register", label: "Criar conta" },
            { href: "/termos-de-uso", label: "Termos de uso" },
            { href: "/politica-de-privacidade", label: "Política de privacidade" },
            { href: "/politica-de-cookies", label: "Política de cookies" },
            { href: "/contato", label: "Contato" },
          ].map((item) => (
          <Link
            key={item.href}
            href={item.href as Route}
            className="rounded-lg px-2 py-1.5 text-sm font-medium text-slate-400 transition-colors hover:bg-muted/5 hover:text-white"
          >
            {item.label}
          </Link>
          ))}
          <a
            href={`mailto:${publicContactEmail}`}
            className="rounded-lg px-2 py-1.5 text-slate-400 transition-colors hover:bg-muted/5 hover:text-white"
          >
            {publicContactEmail}
          </a>
          <a
            href={publicWhatsappUrl}
            target="_blank"
            rel="noreferrer"
            className="rounded-lg px-2 py-1.5 text-slate-400 transition-colors hover:bg-muted/5 hover:text-white"
          >
            WhatsApp {publicWhatsappDisplay}
          </a>
        </div>
      </div>
    </footer>
  );
}

export default SiteFooter;

