import { redirect } from "next/navigation";

import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { SiteHeader } from "@/components/public/site-header";
import { getCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await getCurrentUser().catch(() => null);

  if (currentUser) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const emailParam = params.email;
  const email = typeof emailParam === "string" ? emailParam : "";

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100vh-100px)] max-w-[1240px] gap-8 px-4 pb-12 pt-8 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <div className="space-y-5 self-center">
          <p className="panel-label">Recuperacao de acesso</p>
          <h1 className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            Recupere sua senha em poucos passos
          </h1>
          <p className="max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
            Digite seu e-mail de acesso para receber um link de redefinicao. O link expira em 2
            horas por seguranca.
          </p>
        </div>
        <div className="flex items-center justify-center">
          <ForgotPasswordForm defaultEmail={email} />
        </div>
      </main>
    </div>
  );
}
