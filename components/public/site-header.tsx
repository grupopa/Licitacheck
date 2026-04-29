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
  const dashboardUrl = buildAppAuthUrl("/dashboard");

  return (
    <header className="sticky top-0 z-50 w-full border-b border-[#1F2A44] bg-[#050C1D]/95 shadow-[0_1px_0_rgba(2,6,23,0.6)] backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        
        {/* Logo */}
        <Link
          href="/"
          className="flex items-center rounded-xl border border-[#243248] bg-[#0B1427] px-2 py-1 shadow-sm"
        >
          <LicitacheckLogo tone="light" markClassName="h-9 w-9" wordmarkClassName="text-[1.95rem]" />
        </Link>

        {/* Navigation */}
        <nav className="hidden items-center gap-6 text-sm font-medium text-[#CBD5E1] lg:flex">
          <Link href="/#produto" className="transition-colors hover:text-[#93C5FD]">
            Produto
          </Link>
          <Link href="/#fluxo" className="transition-colors hover:text-[#93C5FD]">
            Como funciona
          </Link>
          <Link href="/#precos" className="transition-colors hover:text-[#93C5FD]">
            Planos
          </Link>
          <Link href={"/contato" as Route} className="transition-colors hover:text-[#93C5FD]">
            Contato
          </Link>
          <Link href="/#faq" className="transition-colors hover:text-[#93C5FD]">
            FAQ
          </Link>
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-3">
          {isAuthenticated ? (
            <Button
              asChild
              className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
            >
              <a href={dashboardUrl}>Abrir painel</a>
            </Button>
          ) : (
            <>
              <Button
                asChild
                variant="ghost"
                className="text-[#CBD5E1] hover:bg-[#111C36] hover:text-[#93C5FD]"
              >
                <Link href="/login">Entrar</Link>
              </Button>

              <Button
                asChild
                className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
              >
                <Link href="/register">Começar agora</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}
