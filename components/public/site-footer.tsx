import Link from "next/link";

import { APP_NAME } from "@/lib/constants";

export function SiteFooter() {
  return (
    <footer className="border-t border-border/70 bg-white/80">
      <div className="grid w-full gap-6 px-4 py-10 text-sm text-slate-600 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8">
        <div>
          <p className="font-display text-xl font-semibold text-slate-950">{APP_NAME}</p>
          <p className="mt-3 max-w-2xl leading-6">
            Plataforma para verificação de competidores por CNPJ, revisão documental
            e organização de indícios de possível inconsistência em licitações.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href="/pricing" className="transition-colors hover:text-slate-950">
            Preços
          </Link>
          <Link href="/login" className="transition-colors hover:text-slate-950">
            Entrar
          </Link>
          <Link href="/register" className="transition-colors hover:text-slate-950">
            Criar conta
          </Link>
          <a href="/termos" className="transition-colors hover:text-slate-950">
            Termos de uso
          </a>
          <a href="/privacidade" className="transition-colors hover:text-slate-950">
            Politica de privacidade
          </a>
          <a
            href="mailto:contato@licitacheck.local"
            className="transition-colors hover:text-slate-950"
          >
            Contato comercial
          </a>
        </div>
      </div>
    </footer>
  );
}
