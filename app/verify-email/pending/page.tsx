import Link from "next/link";

import { AuthPageShell } from "@/components/auth/auth-page-shell";
import { ResendVerificationForm } from "@/components/auth/resend-verification-form";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPendingPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const emailParam = params.email;
  const email = typeof emailParam === "string" ? emailParam : "";

  return (
    <AuthPageShell
      title="Confirme seu e-mail antes de entrar"
      subtitle="Enviamos um link de ativação para liberar o acesso ao painel operacional."
    >
      <div className="space-y-4">
        <div className="rounded-lg border border-emerald-200 bg-background/90 p-4 text-sm leading-6 text-muted-foreground shadow-sm">
          <p className="font-semibold text-foreground">Cadastro criado.</p>
          <p className="mt-1">Enviamos um link de ativação para seu e-mail.</p>
          <p className="mt-2">
            Já ativou?{" "}
            <Link href="/login" className="font-semibold text-primary">
              Ir para o login
            </Link>
          </p>
        </div>
        <ResendVerificationForm defaultEmail={email} />
      </div>
    </AuthPageShell>
  );
}

