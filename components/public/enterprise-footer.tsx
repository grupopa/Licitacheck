import type { Route } from "next";
import Link from "next/link";
import { Mail } from "lucide-react";

import { LicitacheckLogo } from "@/components/public/brand-logo";
import {
  publicCompanyCnpj,
  publicCompanyName,
  publicContactEmail,
} from "@/lib/public-contact";

export function EnterpriseFooter() {
  return (
    <footer className="bg-foreground text-white">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-4">
          {/* Brand Column */}
          <div className="lg:col-span-2">
            <LicitacheckLogo
              tone="light"
              markClassName="h-10 w-10"
              wordmarkClassName="text-2xl sm:text-3xl font-bold"
            />
            <p className="mt-4 max-w-md leading-relaxed text-muted-foreground">
              Plataforma inteligente para busca e análise de editais, verificação de competidores,
              revisão documental e organização de indícios para decisão em licitações.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <p className="text-lg font-semibold text-white">{publicCompanyName}</p>
              <p className="text-sm text-muted-foreground">CNPJ {publicCompanyCnpj}</p>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Soluções
            </h3>
            <nav className="mt-4 space-y-2">
              {[
                { href: "/#demo", label: "Produto" },
                { href: "/solucoes", label: "Soluções para licitações" },
                { href: "/licitacoes", label: "Licitações públicas" },
                { href: "/#funcionalidades", label: "Como funciona" },
                { href: "/#precos", label: "Planos" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href as Route}
                  className="block rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-foreground hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Legal & Support */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-muted-foreground">
              Suporte & Legal
            </h3>
            <nav className="mt-4 space-y-2">
              {[
                { href: "/termos-de-uso", label: "Termos de uso" },
                { href: "/politica-de-privacidade", label: "Política de privacidade" },
                { href: "/politica-de-cookies", label: "Política de cookies" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href as Route}
                  className="block rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-foreground hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 border-t border-border pt-8">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <p className="text-sm text-muted-foreground">
              © {new Date().getFullYear()} {publicCompanyName}. Todos os direitos reservados.
            </p>
            <a
              href={`mailto:${publicContactEmail}`}
              className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-foreground hover:text-white"
            >
              <Mail className="h-4 w-4" aria-hidden="true" />
              {publicContactEmail}
            </a>
          </div>
        </div>
      </div>
    </footer>
  );
}

