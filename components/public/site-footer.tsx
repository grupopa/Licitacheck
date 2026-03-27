import Image from "next/image";
import Link from "next/link";

import { APP_NAME } from "@/lib/constants";

export function SiteFooter() {
  return (
    <footer className="border-t border-[#93C5FD] bg-[#2563EB]">
      <div className="grid w-full gap-6 px-4 py-10 text-sm text-white/90 sm:px-6 lg:grid-cols-[1.2fr_0.8fr] lg:px-8">
        <div>
          <Image
            src="/brand/licitacheck-logo.png"
            alt={`${APP_NAME} logo`}
            width={945}
            height={300}
            className="h-14 w-auto sm:h-16"
          />
          <p className="mt-3 max-w-2xl leading-6 text-white/90">
            Plataforma para Busca e analise de editais e verificacao de competidores por CNPJ, revisao documental e organizacao
            de indicios para decisao em licitacoes.
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Link href="/pricing" className="transition-colors hover:text-white">
            Precos
          </Link>
          <Link href="/login" className="transition-colors hover:text-white">
            Entrar
          </Link>
          <Link href="/register" className="transition-colors hover:text-white">
            Criar conta
          </Link>
          <a href="/termos" className="transition-colors hover:text-white">
            Termos de uso
          </a>
          <a href="/privacidade" className="transition-colors hover:text-white">
            Politica de privacidade
          </a>
          <a href="mailto:contato@licitacheck.local" className="transition-colors hover:text-white">
            Contato comercial
          </a>
        </div>
      </div>
    </footer>
  );
}

