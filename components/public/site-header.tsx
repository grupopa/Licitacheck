import type { Route } from "next";
import Link from "next/link";

import { LicitacheckLogo } from "@/components/public/brand-logo";
import { Button } from "@/components/ui/button";
import { buildAppAuthUrl } from "@/server/auth/auth-url";

export function SiteHeader({
  isAuthenticated = false
}: {
  isAuthenticated?: boolean;
}) {
  const dashboardUrl = buildAppAuthUrl("/inicio");

  return (
    <header className="sticky top-0 z-50 w-full border-b border-border/10 bg-[#0A1929]/95 backdrop-blur-md supports-[backdrop-filter]:bg-[#0A1929]/80">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-4 py-3 sm:px-6 lg:px-8">
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center rounded-xl px-2 py-1 transition-opacity hover:opacity-90"
        >
          <LicitacheckLogo
            tone="light"
            className="min-w-0 gap-2 sm:gap-3"
            markClassName="h-8 w-8 sm:h-9 sm:w-9"
            wordmarkClassName="truncate text-[1.35rem] sm:text-[1.95rem]"
          />
        </Link>

        <nav className="hidden items-center gap-1 text-sm font-medium lg:flex">
          {[
            { href: "/#produto", label: "Produto" },
            { href: "/#fluxo", label: "Como funciona" },
            { href: "/#precos", label: "Planos" },
            { href: "/contato", label: "Contato" },
            { href: "/#faq", label: "FAQ" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href as Route}
              className="rounded-lg px-3 py-2 text-sm font-medium text-slate-300 transition-colors hover:bg-white/5 hover:text-white focus-visible:ring-2 focus-visible:ring-white/30 focus-visible:outline-none"
            >
              {item.label}
            </Link>
          ))}
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-3">
          {isAuthenticated ? (
            <Button asChild>
              <a href={dashboardUrl}>Abrir painel</a>
            </Button>
          ) : (
            <>
              <Button
                asChild
                variant="ghost"
                className="h-10 px-3 text-slate-300 hover:bg-white/5 hover:text-white sm:h-11 sm:px-5"
              >
                <Link href="/login">Entrar</Link>
              </Button>
              <Button asChild className="h-10 px-4 sm:h-11 sm:px-5">
                <Link href="/register" className="leading-tight">
                  <span className="sm:hidden">Começar</span>
                  <span className="hidden sm:inline">Começar agora</span>
                </Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
