import Link from "next/link";
import { Brain, Radar, Shield, Sparkles, Zap } from "lucide-react";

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
    <main className="relative min-h-screen overflow-hidden">
      {/* Full-screen split layout */}
      <div className="flex min-h-screen">
        {/* Left Panel — Hero branding */}
        <section className="relative hidden w-[55%] overflow-hidden bg-[radial-gradient(ellipse_at_top_left,_#1e3a8a_0%,_#0f172a_60%)] lg:flex lg:flex-col lg:justify-between">
          {/* Background effects */}
          <div className="absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true">
            <div className="absolute top-20 left-[15%] w-72 h-72 bg-blue-500/15 rounded-full blur-[100px] animate-pulse"></div>
            <div className="absolute bottom-32 right-[10%] w-96 h-96 bg-purple-500/10 rounded-full blur-[120px] animate-pulse [animation-delay:1.5s]"></div>
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[400px] h-[400px] bg-cyan-500/5 rounded-full blur-[150px]"></div>
          </div>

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
                Inteligência para{" "}
                <span className="bg-gradient-to-r from-cyan-400 to-blue-300 bg-clip-text text-transparent">
                  vencer licitações
                </span>{" "}
                com confiança.
              </h1>
              <p className="mt-4 text-base leading-7 text-blue-200/70">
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
                    className="flex items-start gap-4 rounded-2xl border border-white/[0.06] bg-white/[0.03] backdrop-blur-sm p-4 transition-colors hover:bg-white/[0.06]"
                  >
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-blue-500 to-cyan-500 shadow-lg shadow-blue-500/20">
                      <Icon className="h-5 w-5 text-white" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-white">
                        {item.label}
                      </span>
                      <span className="mt-0.5 block text-sm leading-6 text-blue-200/60">
                        {item.text}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Bottom stats */}
          <div className="relative border-t border-white/[0.06] px-12 py-6 xl:px-16">
            <div className="flex items-center gap-8 text-sm text-blue-300/60">
              <span className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-amber-400/80" />
                +500 empresas ativas
              </span>
              <span>•</span>
              <span>R$ 4,2B em oportunidades</span>
              <span>•</span>
              <span>92% satisfação</span>
            </div>
          </div>
        </section>

        {/* Right Panel — Form */}
        <section className="flex w-full flex-col items-center justify-center bg-white px-6 py-10 sm:px-10 lg:w-[45%] lg:px-16 xl:px-20">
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
            <h2 className="text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
              {title}
            </h2>
            <p className="mt-2 text-sm leading-6 text-neutral-500">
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
