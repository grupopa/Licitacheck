import Link from "next/link";

import { ResendVerificationForm } from "@/components/auth/resend-verification-form";
import { SiteHeader } from "@/components/public/site-header";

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
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100vh-100px)] max-w-[1240px] gap-8 px-4 pb-12 pt-8 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <div className="space-y-5 self-center">
          <p className="panel-label">Ativação da conta</p>
          <h1 className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            Confirme seu e-mail antes de entrar
          </h1>
          <p className="max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
            O acesso ao painel só é liberado depois que você clicar no link enviado para o e-mail
            cadastrado.
          </p>
          <div className="space-y-3 rounded-[28px] border border-border/80 bg-white/80 p-5">
            <p className="text-sm font-semibold text-slate-900">Próximos passos</p>
            <ul className="space-y-2 text-sm leading-6 text-muted-foreground">
              <li>
                1. Abra sua caixa de entrada e procure o assunto &quot;Ative sua conta LicitaCheck&quot;.
              </li>
              <li>2. Clique no botão de ativação.</li>
              <li>3. Volte para a plataforma e faça login.</li>
            </ul>
            <p className="text-sm text-muted-foreground">
              Não encontrou a mensagem? Verifique spam, promoções ou solicite um novo link.
            </p>
            <p className="text-sm text-muted-foreground">
              Já ativou?{" "}
              <Link href="/login" className="font-semibold text-primary">
                Ir para o login
              </Link>
            </p>
          </div>
        </div>
        <div className="flex items-center justify-center">
          <ResendVerificationForm defaultEmail={email} />
        </div>
      </main>
    </div>
  );
}

