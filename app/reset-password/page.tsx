import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";

import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { Button } from "@/components/ui/button";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import { getCurrentUser, resolveAuthenticatedAppEntryPath } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await getCurrentUser().catch(() => null);

  if (currentUser) {
    const redirectPath = await resolveAuthenticatedAppEntryPath(currentUser.id);
    redirect(buildAppAuthUrl(redirectPath) as Route);
  }

  const params = await searchParams;
  const tokenParam = params.token;
  const token = typeof tokenParam === "string" ? tokenParam.trim() : "";

  return (
    <AuthPageShell
      title="Defina uma nova senha para entrar no painel"
      subtitle="Use uma senha forte para proteger sua conta e encerrar sessões anteriores."
    >
      {token ? (
        <ResetPasswordForm token={token} />
      ) : (
        <div className="w-full rounded-lg border border-slate-200/80 bg-white/95 p-6 shadow-[0_24px_80px_-48px_rgba(15,23,42,0.55)] backdrop-blur sm:p-8">
          <div className="space-y-2 text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-primary">
              Link inválido
            </p>
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
              Não foi possível validar o token
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Solicite um novo link de recuperação para redefinir sua senha com segurança.
            </p>
          </div>
          <Button asChild className="mt-6 h-11 w-full rounded-lg">
            <Link href={"/forgot-password" as Route}>Solicitar novo link</Link>
          </Button>
        </div>
      )}
    </AuthPageShell>
  );
}
