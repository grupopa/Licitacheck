import { redirect } from "next/navigation";

import { LoginForm } from "@/components/auth/login-form";
import { SiteHeader } from "@/components/public/site-header";
import { getCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const currentUser = await getCurrentUser().catch(() => null);

  if (currentUser) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100vh-100px)] max-w-[1240px] gap-8 px-4 pb-12 pt-8 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <div className="space-y-5 self-center">
          <p className="panel-label">Plataforma</p>
          <h1 className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            Entre para acompanhar anÃ¡lises, relatÃ³rios e planos
          </h1>
          <p className="max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
            O acesso autenticado libera o painel operacional, a gestÃ£o dos casos e o console
            administrativo para quem tiver permissÃ£o e conta ativada.
          </p>
        </div>
        <div className="flex items-center justify-center">
          <LoginForm />
        </div>
      </main>
    </div>
  );
}

