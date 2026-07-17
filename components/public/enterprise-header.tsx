"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState, useEffect } from "react";
import { Menu, X, ArrowRight } from "lucide-react";

import { LicitacheckLogo } from "@/components/public/brand-logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function EnterpriseHeader({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const handleScroll = () => setIsScrolled(window.scrollY > 20);
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  const dashboardUrl = "/inicio";

  const navLinks = [
    { href: "/#demo", label: "Produto" },
    { href: "/#funcionalidades", label: "Como Funciona" },
    { href: "/#depoimentos", label: "Resultados" },
    { href: "/#precos", label: "Planos" },
  ];

  return (
    <header
      className={cn(
        "fixed top-0 z-50 w-full transition-all duration-300",
        isScrolled
          ? "bg-white/80 backdrop-blur-xl border-b border-neutral-200/50 shadow-sm"
          : "bg-transparent"
      )}
    >
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3 sm:px-6 lg:px-8">
        {/* Logo */}
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center rounded-lg transition-opacity hover:opacity-80"
        >
          <LicitacheckLogo
            tone={isScrolled ? "dark" : "light"}
            className="min-w-0 gap-2 sm:gap-3"
            markClassName="h-8 w-8 sm:h-9 sm:w-9"
            wordmarkClassName="truncate text-xl sm:text-2xl font-semibold"
          />
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-1 text-sm font-medium lg:flex">
          {navLinks.map((item) => (
            <Link
              key={item.href}
              href={item.href as Route}
              className={cn(
                "rounded-full px-4 py-2 text-sm font-medium transition-all duration-200",
                isScrolled
                  ? "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                  : "text-white/80 hover:text-white hover:bg-white/10"
              )}
            >
              {item.label}
            </Link>
          ))}
        </nav>

        {/* Desktop CTA Buttons */}
        <div className="hidden shrink-0 items-center gap-3 sm:flex">
          {isAuthenticated ? (
            <Button asChild>
              <a href={dashboardUrl}>Abrir painel</a>
            </Button>
          ) : (
            <>
              <Button
                asChild
                variant="ghost"
                className={cn(
                  "h-10 px-5 rounded-full font-medium transition-all duration-200",
                  isScrolled
                    ? "text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900"
                    : "text-white/90 hover:text-white hover:bg-white/10"
                )}
              >
                <Link href="/login">Entrar</Link>
              </Button>
              <Button
                asChild
                className={cn(
                  "h-10 px-6 rounded-full font-semibold transition-all duration-200 group",
                  isScrolled
                    ? "bg-blue-600 hover:bg-blue-700 text-white shadow-md shadow-blue-600/20"
                    : "bg-white text-blue-700 hover:bg-blue-50 shadow-lg shadow-white/10"
                )}
              >
                <Link href="/register">
                  Começar grátis
                  <ArrowRight className="ml-1.5 h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </Link>
              </Button>
            </>
          )}
        </div>

        {/* Mobile Menu Button */}
        <button
          type="button"
          className={cn(
            "lg:hidden rounded-full p-2.5 transition-colors",
            isScrolled
              ? "text-neutral-700 hover:bg-neutral-100"
              : "text-white hover:bg-white/10"
          )}
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          aria-expanded={isMenuOpen}
          aria-label={isMenuOpen ? "Fechar menu" : "Abrir menu"}
        >
          {isMenuOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile Navigation */}
      {isMenuOpen && (
        <div className="lg:hidden bg-white/95 backdrop-blur-xl border-t border-neutral-200/50 shadow-xl">
          <nav className="px-4 py-6">
            <div className="flex flex-col gap-1">
              {navLinks.map((item) => (
                <Link
                  key={item.href}
                  href={item.href as Route}
                  className="rounded-xl px-4 py-3 text-neutral-700 font-medium transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                  onClick={() => setIsMenuOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
              <div className="flex flex-col gap-3 pt-4 border-t border-neutral-200 mt-4">
                {isAuthenticated ? (
                  <Button asChild className="w-full h-12 rounded-full">
                    <a href={dashboardUrl}>Abrir painel</a>
                  </Button>
                ) : (
                  <>
                    <Button
                      asChild
                      variant="outline"
                      className="w-full h-12 rounded-full"
                    >
                      <Link href="/login">Entrar</Link>
                    </Button>
                    <Button asChild className="w-full h-12 rounded-full bg-blue-600 hover:bg-blue-700">
                      <Link href="/register">
                        Começar teste grátis
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </>
                )}
              </div>
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
