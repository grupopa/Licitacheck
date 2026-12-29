import Link from "next/link";
import type { Metadata } from "next";
import { CheckCircle2, XCircle, AlertTriangle } from "lucide-react";

import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Cancelar recebimento | LicitaCheck",
  robots: "noindex"
};

const MODE_LABELS: Record<string, string> = {
  daily: "digest diário",
  weekly: "digest semanal",
  all: "todos os digests de oportunidades"
};

const ERROR_MESSAGES: Record<string, string> = {
  "missing-token": "O link de cancelamento está incompleto.",
  invalid: "O link de cancelamento é inválido ou foi mal formatado.",
  expired: "O link de cancelamento expirou. Acesse suas preferências para ajustar as notificações.",
  tampered: "O link de cancelamento foi adulterado e não pode ser processado.",
  "server-error": "Ocorreu um erro ao processar o cancelamento. Tente novamente mais tarde."
};

export default async function UnsubscribePage({
  searchParams
}: {
  searchParams: Promise<{ success?: string; error?: string; mode?: string }>;
}) {
  const params = await searchParams;
  const isSuccess = params.success === "1";
  const error = params.error;
  const mode = params.mode ?? "all";
  const modeLabel = MODE_LABELS[mode] ?? "notificações de oportunidades";

  return (
    <div className="flex min-h-screen items-center justify-center bg-muted px-4 py-16">
      <div className="w-full max-w-md space-y-6 text-center">
        {isSuccess ? (
          <>
            <div className="flex justify-center">
              <CheckCircle2 className="h-14 w-14 text-success" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold text-foreground">
                Cancelamento confirmado
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Você foi removido do {modeLabel}. Não receberá mais esses e-mails.
              </p>
              <p className="text-sm leading-6 text-muted-foreground">
                Para reativar ou ajustar suas preferências, acesse as configurações da conta.
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Button asChild variant="outline">
                <Link href="/account">Configurações da conta</Link>
              </Button>
              <Button asChild>
                <Link href="/radar">Ir para o Radar</Link>
              </Button>
            </div>
          </>
        ) : error ? (
          <>
            <div className="flex justify-center">
              {error === "expired" ? (
                <AlertTriangle className="h-14 w-14 text-warning" />
              ) : (
                <XCircle className="h-14 w-14 text-destructive" />
              )}
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold text-foreground">
                {error === "expired" ? "Link expirado" : "Link inválido"}
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                {ERROR_MESSAGES[error] ?? ERROR_MESSAGES.invalid}
              </p>
            </div>
            <div className="flex flex-col gap-3 sm:flex-row sm:justify-center">
              <Button asChild variant="outline">
                <Link href="/account">Ajustar preferências</Link>
              </Button>
              <Button asChild>
                <Link href="/login">Entrar na conta</Link>
              </Button>
            </div>
          </>
        ) : (
          <>
            <div className="flex justify-center">
              <AlertTriangle className="h-14 w-14 text-muted-foreground" />
            </div>
            <div className="space-y-2">
              <h1 className="text-2xl font-semibold text-foreground">
                Cancelamento de notificações
              </h1>
              <p className="text-sm leading-6 text-muted-foreground">
                Use o link enviado no e-mail para cancelar o recebimento de notificações.
              </p>
            </div>
            <Button asChild variant="outline">
              <Link href="/account">Ir para configurações</Link>
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
