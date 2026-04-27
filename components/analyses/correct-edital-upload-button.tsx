"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";

import { Button } from "@/components/ui/button";

export function CorrectEditalUploadButton({
  analysisId,
  className,
  size = "sm",
  variant = "outline"
}: {
  analysisId: string;
  className?: string;
  size?: "sm" | "default";
  variant?: "outline" | "default";
}) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isPending, startTransition] = useTransition();
  const [message, setMessage] = useState<string | null>(null);

  const upload = (file: File | null | undefined) => {
    if (!file) return;
    setMessage(null);

    startTransition(async () => {
      try {
        const formData = new FormData();
        formData.set("bucket", "EDITAL");
        formData.append("files", file);

        const uploadResponse = await fetch(`/api/analyses/${analysisId}/upload`, {
          method: "POST",
          body: formData
        });

        if (!uploadResponse.ok) {
          const payload = (await uploadResponse.json().catch(() => null)) as { error?: string } | null;
          setMessage(payload?.error ?? "Falha ao enviar edital.");
          return;
        }

        const reextractResponse = await fetch(`/api/analyses/${analysisId}/reextract`, {
          method: "POST"
        });

        if (!reextractResponse.ok) {
          setMessage("Edital enviado. Reprocessamento ainda não concluiu; tente reprocessar em instantes.");
          router.refresh();
          return;
        }

        setMessage("Análise atualizada com edital enviado pelo usuário.");
        router.refresh();
      } catch {
        setMessage("Falha de comunicação durante o envio do edital.");
      } finally {
        if (inputRef.current) {
          inputRef.current.value = "";
        }
      }
    });
  };

  return (
    <div className="flex flex-col gap-2">
      <input
        ref={inputRef}
        type="file"
        accept=".pdf,application/pdf"
        className="hidden"
        onChange={(event) => upload(event.target.files?.[0])}
      />
      <Button
        type="button"
        size={size}
        variant={variant}
        className={className}
        disabled={isPending}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="h-4 w-4" />
        {isPending ? "Enviando edital..." : "Enviar edital correto"}
      </Button>
      {message ? <p className="text-xs text-muted-foreground">{message}</p> : null}
    </div>
  );
}
