import Link from "next/link";
import { Brain, Radar, Shield, Zap } from "lucide-react";

import { LicitacheckLogo } from "@/components/public/brand-logo";

type AuthPageShellProps = {
  children: React.ReactNode;
  title: string;
  subtitle: string;
};

const highlights = [
  {
    icon: Shield,
    label: "Dados protegidos",
    text: "Criptografia, LGPD e infraestrutura 100% no Brasil.",
  },
  {
    icon: Brain,
    label: "IA que entende licitações",
    text: "Análise completa de editais em menos de 3 minutos.",
  },
  {
    icon: Radar,
    label: "Radar inteligente",
    text: "+30 portais monitorados com matching automático.",
  },
  {
    icon: Zap,
    label: "Decisões aceleradas",
    text: "De horas de leitura para minutos de decisão.",
  },
];

export function AuthPageShell({ children, title, subtitle }: AuthPageShellProps) {
  return (
    <main className="relative min-h-screen">
      {/* Full-screen split layout */}
      <div className="flex min-h-screen">
        {/* Left Panel — Hero branding */}
        <section className="relative hidden w-[55%] overflow-hidden bg-foreground lg:flex lg:flex-col lg:justify-between">
          {/* Dot pattern */}
          <div className="absolute inset-0 opacity-[0.03]" aria-hidden="true">
            <div className="h-full w-full bg-[radial-gradient(circle,_white_1px,_transparent_1px)] bg-[size:32px_32px]"></div>
          </div>

          {/* Content */}
          <div className="relative flex flex-1 flex-col justify-center px-12 py-16 xl:px-16">
            {/* Logo */}
            <Link href="/" className="mb-12 inline-flex w-fit items-center">
              <LicitacheckLogo
                tone="light"
                markClassName="h-10 w-10"
                wordmarkClassName="text-2xl font-bold"
              />
            </Link>

            {/* Headline */}
            <div className="max-w-lg">
              <h1 className="text-3xl font-bold tracking-tight text-white xl:text-4xl">
                Inteligência para vencer licitações com confiança.
              </h1>
              <p className="mt-4 text-base leading-7 text-muted-foreground/70">
                Descubra oportunidades, analise editais com IA e tome decisões estratégicas em minutos.
              </p>
            </div>

            {/* Feature highlights */}
            <div className="mt-12 grid gap-4 max-w-lg">
              {highlights.map((item) => {
                const Icon = item.icon;
                return (
                  <div
                    key={item.label}
                    className="flex items-start gap-4 rounded-2xl border border-white/10 bg-muted/5 p-4 transition-colors hover:bg-muted/10"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/20 text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-white">
                        {item.label}
                      </span>
                      <span className="mt-0.5 block text-sm leading-6 text-muted-foreground/60">
                        {item.text}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom stats */}
          <div className="relative border-t border-white/10 px-12 py-6 xl:px-16">
            <div className="flex items-center gap-8 text-sm text-muted-foreground/60">
              <span>+500 empresas ativas</span>
              <span>•</span>
              <span>R$ 4,2B em oportunidades</span>
              <span>•</span>
              <span>92% satisfação</span>
            </div>
          </div>
        </section>

        {/* Right Panel — Form */}
        <section className="flex w-full flex-col items-center justify-center bg-background px-6 py-10 sm:px-10 lg:w-[45%] lg:px-16 xl:px-20">
          {/* Mobile logo */}
          <div className="mb-10 lg:hidden self-start">
            <Link href="/" className="inline-flex items-center">
              <LicitacheckLogo
                markClassName="h-9 w-9"
                wordmarkClassName="text-xl font-bold"
              />
            </Link>
          </div>

          {/* Form header */}
          <div className="mb-8 w-full max-w-[420px] text-center">
            <h2 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {subtitle}
            </p>
          </div>

          {/* Form content */}
          <div className="w-full max-w-[420px]">
            {children}
          </div>
        </section>
      </div>
    </main>
  );
}
