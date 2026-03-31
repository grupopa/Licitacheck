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
    <header className="sticky top-0 z-50 w-full border-b border-[#E5E7EB] bg-white/90 backdrop-blur">
      <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-6 lg:px-8">
        
        {/* Logo */}
        <Link href="/" className="flex items-center">
          <Image
            src="/brand/licitacheck-logo.png"
            alt={`${APP_NAME} logo`}
            width={913}
            height={285}
            priority
            className="h-12 w-auto sm:h-14"
          />
        </Link>

        {/* Navigation */}
        <nav className="hidden items-center gap-6 text-sm font-medium text-[#475467] lg:flex">
          <Link href="/#produto" className="transition-colors hover:text-[#0B0F1A]">
            Produto
          </Link>
          <Link href="/#fluxo" className="transition-colors hover:text-[#0B0F1A]">
            Como funciona
          </Link>
          <Link href="/#precos" className="transition-colors hover:text-[#0B0F1A]">
            Planos
          </Link>
          <Link href="/#faq" className="transition-colors hover:text-[#0B0F1A]">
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
              <Link href="/dashboard">Abrir painel</Link>
            </Button>
          ) : (
            <>
              <Button
                asChild
                variant="ghost"
                className="text-[#475467] hover:text-[#0B0F1A]"
              >
                <Link href="/login">Entrar</Link>
              </Button>

              <Button
                asChild
                className="bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
              >
                <Link href="/register">Começar grátis</Link>
              </Button>
            </>
          )}
        </div>
      </div>
    </header>
  );
}