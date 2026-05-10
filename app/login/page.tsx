import { redirect } from "next/navigation";
import type { Route } from "next";

import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { LoginForm } from "@/components/auth/login-form";
import { buildAppAuthUrl } from "@/server/auth/auth-url";
import { getEnabledOAuthProviders } from "@/server/auth/oauth-availability";
import { getCurrentUser, resolveAuthenticatedAppEntryPath } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const currentUser = await getCurrentUser().catch(() => null);

  if (currentUser) {
    const redirectPath = await resolveAuthenticatedAppEntryPath(currentUser.id);
    redirect(buildAppAuthUrl(redirectPath) as Route);
  }

  return (
    <AuthPageShell
      title="Entrar no LicitaCheck"
      subtitle="Acesse sua conta para acompanhar oportunidades, análises e propostas."
    >
      <LoginForm enabledOAuthProviders={getEnabledOAuthProviders()} />
    </AuthPageShell>
  );
}

