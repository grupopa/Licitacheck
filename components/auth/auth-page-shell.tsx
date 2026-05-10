import Link from "next/link";
import { ShieldCheck, Sparkles, Workflow } from "lucide-react";

type AuthPageShellProps = {
  children: React.ReactNode;
  title: string;
  subtitle: string;
};

const highlights = [
  {
    icon: ShieldCheck,
    label: "Sessões protegidas",
    text: "Acesso seguro para dados, análises e propostas."
  },
  {
    icon: Workflow,
    label: "Operação integrada",
    text: "Radar, oportunidades e documentos no mesmo ambiente."
  },
  {
    icon: Sparkles,
    label: "AI Lab conectado",
    text: "Relatórios e inteligência operacional preservados no fluxo."
  }
];

export function AuthPageShell({ children, title, subtitle }: AuthPageShellProps) {
  return (
    <main className="min-h-screen bg-[linear-gradient(135deg,#f8fafc_0%,#eef6ff_48%,#f7fbef_100%)] px-4 py-6 text-slate-950 sm:px-6 lg:px-8">
      <div className="mx-auto flex min-h-[calc(100vh-48px)] w-full max-w-6xl flex-col">
        <Link href="/" className="inline-flex w-fit items-center gap-3 text-slate-950">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-sm font-bold text-primary-foreground shadow-sm">
            LC
          </span>
          <span className="text-lg font-semibold tracking-tight">LicitaCheck</span>
        </Link>

        <div className="grid flex-1 items-center gap-8 py-10 lg:grid-cols-[minmax(0,0.95fr)_minmax(420px,480px)] lg:py-14">
          <section className="hidden max-w-2xl space-y-8 lg:block">
            <div className="space-y-4">
              <p className="text-sm font-semibold uppercase tracking-[0.16em] text-primary">
                Plataforma B2G
              </p>
              <h1 className="max-w-xl text-4xl font-semibold tracking-tight text-slate-950">
                {title}
              </h1>
              <p className="max-w-xl text-base leading-7 text-slate-600">{subtitle}</p>
            </div>

            <div className="grid max-w-xl gap-3">
              {highlights.map((item) => {
                const Icon = item.icon;

                return (
                  <div
                    key={item.label}
                    className="grid grid-cols-[40px_1fr] gap-3 rounded-lg border border-white/70 bg-white/55 p-4 shadow-sm backdrop-blur"
                  >
                    <span className="flex h-10 w-10 items-center justify-center rounded-lg border border-primary/15 bg-primary/10 text-primary">
                      <Icon className="h-5 w-5" aria-hidden="true" />
                    </span>
                    <span>
                      <span className="block text-sm font-semibold text-slate-950">
                        {item.label}
                      </span>
                      <span className="mt-1 block text-sm leading-6 text-slate-600">
                        {item.text}
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          </section>

          <section className="mx-auto w-full max-w-[480px]">{children}</section>
        </div>
      </div>
    </main>
  );
}
