import type { Route } from "next";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";

import { LoginForm } from "@/components/auth/login-form";
import { LicitacheckLogo } from "@/components/public/brand-logo";
import { getAdminPermissionSet } from "@/server/admin/admin-permission-service";
import { resolveAdminPortalHomePath } from "@/server/auth/admin-portal";
import {
  buildAdminPortalUrl,
  buildAppAuthUrl,
  isAdminPortalHost
} from "@/server/auth/auth-url";
import { getCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function AdminLoginPage() {
  const requestHeaders = await headers();
  const requestHost =
    requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");

  if (!isAdminPortalHost(requestHost)) {
    redirect(buildAdminPortalUrl("/admin-login", requestHost) as Route);
  }

  const currentUser = await getCurrentUser().catch(() => null);

  if (currentUser?.role === "ADMIN") {
    const permissionSet = await getAdminPermissionSet(currentUser.id);
    redirect(resolveAdminPortalHomePath(permissionSet));
  }

  if (currentUser) {
    redirect(buildAppAuthUrl("/inicio") as Route);
  }

  return (
    <div className="min-h-screen bg-[#F2F5F9]">
      <main className="mx-auto grid min-h-screen w-full max-w-[1200px] gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <section className="rounded-[28px] border border-[#D7DEEA] bg-white p-8 shadow-sm">
          <LicitacheckLogo markClassName="h-8 w-8" wordmarkClassName="text-[1.7rem]" />
          <div className="inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-[#EAF1FF] text-blue-600 dark:text-blue-400">
            <ShieldCheck className="h-6 w-6" />
          </div>
          <p className="mt-6 text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
            Admin Portal
          </p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-foreground">
            Painel administrativo
          </h1>
          <p className="mt-4 text-sm leading-7 text-[#475569]">
            Acesso exclusivo para equipe operacional. Aqui você gerencia usuários administrativos,
            páginas públicas em HTML, planos e configuração de produção.
          </p>

          <div className="mt-8 space-y-3 rounded-2xl border border-[#E2E8F0] bg-background p-4 text-sm text-[#334155]">
            <p className="font-medium text-[#0F172A]">Boas práticas de acesso</p>
            <ul className="space-y-2">
              <li>Use e-mail corporativo para cada membro da equipe.</li>
              <li>Não compartilhe credenciais entre operadores.</li>
              <li>Revogue acessos imediatamente quando necessário.</li>
            </ul>
          </div>
        </section>

        <div className="flex items-center justify-center">
          <LoginForm
            endpoint="/api/auth/admin-login"
            fallbackRedirectTo={"/admin" as Route}
            submitLabel="Entrar no Admin"
            loadingLabel="Validando acesso..."
            showRegisterLinks={false}
            showSocialAuth={false}
          />
        </div>
      </main>
    </div>
  );
}
