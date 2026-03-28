import Link from "next/link";
import type { Route } from "next";
import { redirect } from "next/navigation";

import { ResetPasswordForm } from "@/components/auth/reset-password-form";
import { SiteHeader } from "@/components/public/site-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getCurrentUser } from "@/server/auth/session";

export const dynamic = "force-dynamic";

export default async function ResetPasswordPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const currentUser = await getCurrentUser().catch(() => null);

  if (currentUser) {
    redirect("/dashboard");
  }

  const params = await searchParams;
  const tokenParam = params.token;
  const token = typeof tokenParam === "string" ? tokenParam.trim() : "";

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto grid min-h-[calc(100vh-100px)] max-w-[1240px] gap-8 px-4 pb-12 pt-8 sm:px-6 lg:grid-cols-[0.95fr_1.05fr] lg:px-8">
        <div className="space-y-5 self-center">
          <p className="panel-label">Nova senha</p>
          <h1 className="text-4xl font-semibold tracking-tight text-slate-950 sm:text-5xl">
            Defina uma nova senha para entrar no painel
          </h1>
          <p className="max-w-xl text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">
            Use uma senha forte para proteger sua conta. Depois da redefinicao, todas as sessoes
            anteriores serao encerradas.
          </p>
        </div>
        <div className="flex items-center justify-center">
          {token ? (
            <ResetPasswordForm token={token} />
          ) : (
            <Card className="surface-strong w-full max-w-[520px]">
              <CardHeader>
                <p className="panel-label">Link invalido</p>
                <CardTitle className="mt-2 text-3xl">Nao foi possivel validar o token</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm leading-6 text-muted-foreground">
                  Solicite um novo link de recuperacao para redefinir sua senha com seguranca.
                </p>
                <Button asChild className="w-full">
                  <Link href={"/forgot-password" as Route}>Solicitar novo link</Link>
                </Button>
              </CardContent>
            </Card>
          )}
        </div>
      </main>
    </div>
  );
}
