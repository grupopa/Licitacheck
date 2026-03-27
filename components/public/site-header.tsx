import Image from "next/image";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/constants";

export function SiteHeader({
  isAuthenticated = false
}: {
  isAuthenticated?: boolean;
}) {
  return (
    <header className="flex w-full items-center justify-between gap-4 bg-[#1D4ED8] px-4 py-4 sm:px-6 lg:px-8">
      <Link href="/" className="flex items-center">
        <Image
          src="/brand/licitacheck-logo.png"
          alt={`${APP_NAME} logo`}
          width={913}
          height={285}
          priority
          className="h-14 w-auto sm:h-16 lg:h-20"
        />
      </Link>

      <nav className="hidden items-center gap-7 text-25 font-medium text-white/90 lg:flex">
        <Link href="/#produto" className="transition-colors hover:text-white">
          Produto
        </Link>
        <Link href="/#novidades" className="transition-colors hover:text-white">
          Novidades
        </Link>
        <Link href="/#fluxo" className="transition-colors hover:text-white">
          Como funciona
        </Link>
        <Link href="/pricing" className="transition-colors hover:text-white">
          Precos
        </Link>
        <Link href="/#faq" className="transition-colors hover:text-white">
          FAQ
        </Link>
      </nav>

      <div className="flex items-center gap-3">
        {isAuthenticated ? (
          <Button asChild className="bg-white text-[#1D4ED8] hover:bg-[#EFF6FF]">
            <Link href="/dashboard">Abrir painel</Link>
          </Button>
        ) : (
          <>
            <Button
              asChild
              variant="outline"
              className="border-white/70 bg-transparent text-white hover:bg-white/10"
            >
              <Link href="/login">Entrar</Link>
            </Button>
            <Button asChild className="bg-white text-[#1D4ED8] hover:bg-[#EFF6FF]">
              <Link href="/register">Comecar agora</Link>
            </Button>
          </>
        )}
      </div>
    </header>
  );
}

