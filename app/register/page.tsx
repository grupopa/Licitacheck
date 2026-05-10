import { redirect } from "next/navigation";
import type { Route } from "next";

import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { RegisterForm } from "@/components/auth/register-form";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import { getEnabledOAuthProviders } from "@/server/auth/oauth-availability";
import { getCurrentUser, resolveAuthenticatedAppEntryPath } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function RegisterPage() {
  const currentUser = await getCurrentUser().catch(() => null);

  if (currentUser) {
    const redirectPath = await resolveAuthenticatedAppEntryPath(currentUser.id);
    redirect(buildAppAuthUrl(redirectPath) as Route);
  }

  return (
    <AuthPageShell
      title="Criar sua conta no LicitaCheck"
      subtitle="Comece a organizar oportunidades, análises e documentos de licitação com mais controle."
    >
      <RegisterForm enabledOAuthProviders={getEnabledOAuthProviders()} />
    </AuthPageShell>
  );
}

