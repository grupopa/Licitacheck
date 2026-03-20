import Link from "next/link";

import { Button } from "@/components/ui/button";
import { APP_NAME } from "@/lib/constants";

export function SiteHeader({
  isAuthenticated = false
}: {
  isAuthenticated?: boolean;
}) {
  return (
    <header className="mx-auto flex w-full max-w-[1240px] items-center justify-between gap-4 px-4 py-6 sm:px-6 lg:px-8">
      <Link href="/" className="flex items-center gap-3">
        <span className="inline-flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-900 text-lg font-semibold text-white">
          L
        </span>
        <span>
          <span className="block font-display text-2xl font-semibold tracking-tight text-slate-950">
            {APP_NAME}
          </span>
          <span className="block text-xs uppercase tracking-[0.24em] text-muted-foreground">
            Procurement intelligence
          </span>
        </span>
      </Link>

      <nav className="hidden items-center gap-7 text-sm font-medium text-slate-600 lg:flex">
        <Link href="/#produto" className="transition-colors hover:text-slate-950">
          Produto
        </Link>
        <Link href="/#novidades" className="transition-colors hover:text-slate-950">
          Novidades
        </Link>
        <Link href="/#fluxo" className="transition-colors hover:text-slate-950">
          Como funciona
        </Link>
        <Link href="/pricing" className="transition-colors hover:text-slate-950">
          Preços
        </Link>
        <Link href="/#faq" className="transition-colors hover:text-slate-950">
          FAQ
        </Link>
      </nav>

      <div className="flex items-center gap-3">
        {isAuthenticated ? (
          <Button asChild>
            <Link href="/dashboard">Abrir painel</Link>
          </Button>
        ) : (
          <>
            <Button asChild variant="outline">
              <Link href="/login">Entrar</Link>
            </Button>
            <Button asChild>
              <Link href="/register">Começar agora</Link>
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
