"use client";

import type { Route } from "next";
import Link from "next/link";
import { useState } from "react";

import { LicitacheckLogo } from "@/components/public/brand-logo";
import { Button } from "@/components/ui/button";

export function EnterpriseHeader({
  isAuthenticated = false,
}: {
  isAuthenticated?: boolean;
}) {
  const [isMenuOpen, setIsMenuOpen] = useState(false);

  const dashboardUrl = "/inicio";

  return (
    <header className="sticky top-0 z-50 w-full border-b border-neutral-200/50 bg-white/95 backdrop-blur-md supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-4 sm:px-6 lg:px-8">
        {/* Logo */}
        <Link
          href="/"
          className="flex min-w-0 shrink-0 items-center rounded-lg px-2 py-1 transition-opacity hover:opacity-90"
        >
          <LicitacheckLogo
            tone="dark"
            className="min-w-0 gap-2 sm:gap-3"
            markClassName="h-8 w-8 sm:h-9 sm:w-9"
            wordmarkClassName="truncate text-xl sm:text-2xl font-semibold"
          />
        </Link>

        {/* Desktop Navigation */}
        <nav className="hidden items-center gap-1 text-sm font-medium lg:flex">
          {[
            { href: "/#produto", label: "Produto" },
            { href: "/#como-funciona", label: "Como funciona" },
            { href: "/#precos", label: "Planos" },
            { href: "/#confianca", label: "Confiança" },
            { href: "/#faq", label: "FAQ" },
          ].map((item) => (
            <Link
              key={item.href}
              href={item.href as Route}
              className="rounded-lg px-3 py-2 text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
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
                className="h-10 px-4 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 sm:h-11 sm:px-6"
              >
                <Link href="/login">Entrar</Link>
              </Button>
              <Button asChild className="h-10 px-6 sm:h-11 sm:px-8">
                <Link href="/register" className="leading-tight">
                  Começar teste grátis
                </Link>
              </Button>
            </>
          )}
        </div>

        {/* Mobile Menu Button */}
        <button
          type="button"
          className="lg:hidden rounded-lg p-2 text-neutral-700 hover:bg-neutral-100"
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          aria-label="Abrir menu"
        >
          <svg
            className="h-6 w-6"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M4 6h16M4 12h16M4 18h16"
            />
          </svg>
        </button>
      </div>

      {/* Mobile Navigation */}
      {isMenuOpen && (
        <div className="lg:hidden border-t border-neutral-200 bg-white">
          <nav className="px-4 py-4">
            <div className="flex flex-col gap-3">
              {[
                { href: "/#produto", label: "Produto" },
                { href: "/#como-funciona", label: "Como funciona" },
                { href: "/#precos", label: "Planos" },
                { href: "/#confianca", label: "Confiança" },
                { href: "/#faq", label: "FAQ" },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href as Route}
                  className="rounded-lg px-3 py-2 text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                  onClick={() => setIsMenuOpen(false)}
                >
                  {item.label}
                </Link>
              ))}
              <div className="flex flex-col gap-3 pt-4 border-t border-neutral-200 mt-4">
                {isAuthenticated ? (
                  <Button asChild className="w-full">
                    <a href={dashboardUrl}>Abrir painel</a>
                  </Button>
                ) : (
                  <>
                    <Button
                      asChild
                      variant="outline"
                      className="w-full"
                    >
                      <Link href="/login">Entrar</Link>
                    </Button>
                    <Button asChild className="w-full">
                      <Link href="/register">Começar teste grátis</Link>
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