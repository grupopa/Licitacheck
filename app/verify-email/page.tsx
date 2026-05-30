import Link from "next/link";

import { SiteHeader } from "@/components/public/site-header";
import { Button } from "@/components/ui/button";
import { verifyEmailToken } from "@/server/auth/email-verification";

export const dynamic = "force-dynamic";

export default async function VerifyEmailPage({
  searchParams
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const tokenParam = params.token;
  const token = typeof tokenParam === "string" ? tokenParam : undefined;

  let state:
    | {
        type: "success";
        title: string;
        description: string;
      }
    | {
        type: "error";
        title: string;
        description: string;
      };

  if (!token) {
    state = {
      type: "error",
      title: "Link de ativação ausente",
      description: "Abra o link completo enviado por e-mail ou solicite um novo envio."
    };
  } else {
    try {
      const result = await verifyEmailToken(token);
      state = {
        type: "success",
        title: "Conta ativada com sucesso",
        description: `O e-mail ${result.email} foi confirmado. Agora você já pode entrar na plataforma.`
      };
    } catch (error) {
      const description =
        error instanceof Error
          ? error.message
          : "Não foi possível validar o link de ativação.";

      state = {
        type: "error",
        title: "Não foi possível ativar a conta",
        description
      };
    }
  }

  return (
    <div className="min-h-screen">
      <SiteHeader />
      <main className="mx-auto flex min-h-[calc(100vh-100px)] max-w-[920px] items-center px-4 pb-12 pt-8 sm:px-6 lg:px-8">
        <section className="surface-strong w-full p-8 md:p-10">
          <p className="panel-label">Verificação</p>
          <h1 className="mt-3 text-4xl font-semibold tracking-tight text-foreground">
            {state.title}
          </h1>
          <p className="mt-4 max-w-2xl text-base leading-7 text-muted-foreground">
            {state.description}
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Button asChild>
              <Link href="/login">Ir para o login</Link>
            </Button>
            <Button asChild variant="outline">
              <Link href="/verify-email/pending">Reenviar ativação</Link>
            </Button>
          </div>
        </section>
      </main>
    </div>
  );
}
