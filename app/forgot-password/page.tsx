import { redirect } from "next/navigation";
import type { Route } from "next";

import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import { getCurrentUser, resolveAuthenticatedAppEntryPath } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function ForgotPasswordPage({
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
  const emailParam = params.email;
  const email = typeof emailParam === "string" ? emailParam : "";

  return (
    <AuthPageShell
      title="Recuperar acesso ao LicitaCheck"
      subtitle="Digite seu e-mail para receber instruções seguras de redefinição de senha."
    >
      <ForgotPasswordForm defaultEmail={email} />
    </AuthPageShell>
  );
}
