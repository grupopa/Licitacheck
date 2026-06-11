import type { Route } from "next";
import Link from "next/link";
import { Mail, MessageCircle } from "lucide-react";

import { LicitacheckLogo } from "@/components/public/brand-logo";
import {
  publicCompanyCnpj,
  publicCompanyName,
  publicContactEmail,
  publicWhatsappDisplay,
  publicWhatsappUrl,
} from "@/lib/public-contact";

export function EnterpriseFooter() {
  return (
    <footer className="bg-neutral-900 text-white">
      <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-12 lg:grid-cols-4">
          {/* Brand Column */}
          <div className="lg:col-span-2">
            <LicitacheckLogo
              tone="light"
              markClassName="h-10 w-10"
              wordmarkClassName="text-2xl sm:text-3xl font-bold"
            />
            <p className="mt-4 max-w-md leading-relaxed text-neutral-300">
              Plataforma inteligente para busca e análise de editais, verificação de competidores,
              revisão documental e organização de indícios para decisão em licitações.
            </p>
            <div className="mt-6 flex flex-col gap-2">
              <p className="text-lg font-semibold text-white">{publicCompanyName}</p>
              <p className="text-sm text-neutral-400">CNPJ {publicCompanyCnpj}</p>
            </div>
          </div>

          {/* Quick Links */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
              Soluções
            </h3>
            <nav className="mt-4 space-y-2">
              {[
                { href: "/#produto", label: "Produto" },
                { href: "/#como-funciona", label: "Como funciona" },
                { href: "/#precos", label: "Planos" },
                { href: "/contato", label: "Contato" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href as Route}
                  className="block rounded-lg px-3 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>

          {/* Legal & Support */}
          <div>
            <h3 className="text-sm font-semibold uppercase tracking-wider text-neutral-400">
              Suporte & Legal
            </h3>
            <nav className="mt-4 space-y-2">
              {[
                { href: "/termos-de-uso", label: "Termos de uso" },
                { href: "/politica-de-privacidade", label: "Política de privacidade" },
                { href: "/politica-de-cookies", label: "Política de cookies" },
                { href: "/faq", label: "FAQ" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href as Route}
                  className="block rounded-lg px-3 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </nav>
          </div>
        </div>

        {/* Bottom Bar */}
        <div className="mt-12 border-t border-neutral-800 pt-8">
          <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
            <p className="text-sm text-neutral-400">
              © {new Date().getFullYear()} {publicCompanyName}. Todos os direitos reservados.
            </p>
            <div className="flex items-center gap-4">
              <a
                href={`mailto:${publicContactEmail}`}
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                {publicContactEmail}
              </a>
              <a
                href={publicWhatsappUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
              >
                <MessageCircle className="h-4 w-4" aria-hidden="true" />
                WhatsApp {publicWhatsappDisplay}
              </a>
            </div>
          </div>
        </div>
      </div>
    </footer>
  );
}