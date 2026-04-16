import Link from "next/link";

import { LicitacheckLogo } from "@/components/public/brand-logo";

export function SiteFooter() {
  return (
    <footer className="border-t border-[#1F2A44] bg-[#040A17]">
      <div className="grid w-full gap-6 px-4 py-10 text-sm text-[#94A3B8] sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8">
        <div>
          <LicitacheckLogo
            tone="light"
            markClassName="h-9 w-9"
            wordmarkClassName="text-[1.9rem] sm:text-[2rem]"
          />
          <p className="mt-3 max-w-2xl leading-6 text-[#94A3B8]">
            Plataforma para busca e análise de editais, verificação de competidores por CNPJ,
            revisão documental e organização de indícios para decisão em licitações.
          </p>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <Link href="/pricing" className="transition-colors hover:text-[#93C5FD]">
            Preços
          </Link>
          <Link href="/login" className="transition-colors hover:text-[#93C5FD]">
            Entrar
          </Link>
          <Link href="/register" className="transition-colors hover:text-[#93C5FD]">
            Criar conta
          </Link>
          <Link href="/termos" className="transition-colors hover:text-[#93C5FD]">
            Termos de uso
          </Link>
          <Link href="/privacidade" className="transition-colors hover:text-[#93C5FD]">
            Política de privacidade
          </Link>
          <a
            href="mailto:contato@licitacheck.com.br"
            className="transition-colors hover:text-[#93C5FD]"
          >
            Contato comercial
          </a>
        </div>
      </div>
    </footer>
  );
}

export default SiteFooter;
