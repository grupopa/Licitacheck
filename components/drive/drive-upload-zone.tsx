"use client";

import { useRef, useState } from "react";
import { FileUp, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";

import { Button } from "@/components/ui/button";
import type { DocumentBucket } from "@prisma/client";

interface UploadZoneProps {
  bucket: DocumentBucket;
  onUploadComplete: () => void;
}

export function DriveUploadZone({ bucket, onUploadComplete }: UploadZoneProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [message, setMessage] = useState("");
  const [isError, setIsError] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const sendFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setIsPending(true);
    setMessage("");
    setIsError(false);

    const fileArray = Array.from(files);
    const formData = new FormData();
    fileArray.forEach((file) => formData.append("file", file));
    formData.append("bucket", bucket);

    try {
      const response = await fetch("/api/drive/files", {
        method: "POST",
        body: formData
      });

      if (!response.ok) {
        const payload = await response.json().catch(() => ({ error: "Erro desconhecido" }));
        setMessage(payload.error || "Falha no upload.");
        setIsError(true);
        return;
      }

      const count = fileArray.length;
      setMessage(
        count === 1
          ? "Arquivo enviado com sucesso."
          : `${count} arquivos enviados com sucesso.`
      );
      setIsError(false);
      onUploadComplete();
    } catch {
      setMessage("Falha de comunicação durante o upload.");
      setIsError(true);
    } finally {
      setIsPending(false);
    }
  };

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border-2 border-dashed px-5 py-6 transition-all duration-200 ${
        isDragging
          ? "border-primary bg-primary/5"
          : "border-neutral-200 bg-neutral-50"
      }`}
      onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => { e.preventDefault(); setIsDragging(false); sendFiles(e.dataTransfer.files); }}
    >
      <div className="flex items-center gap-4">
        <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/20 bg-primary/10">
          {isPending ? (
            <Loader2 className="h-4 w-4 animate-spin text-primary" />
          ) : (
            <FileUp className="h-4 w-4 text-primary" />
          )}
        </div>
        <div className="flex-1">
          <p className="text-sm font-medium text-neutral-700">
            {isPending ? "Enviando..." : "Arraste arquivos aqui ou clique para selecionar"}
          </p>
          <p className="mt-1 text-xs text-neutral-500">PDF, DOCX, TXT</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          onClick={() => inputRef.current?.click()}
          disabled={isPending}
        >
          Selecionar
        </Button>
      </div>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.docx,.txt"
        className="hidden"
        onChange={(e) => sendFiles(e.target.files)}
      />
      {message ? (
        <p
          className={`mt-3 rounded-xl border px-3 py-2 text-xs ${
            isError
              ? "border-destructive/20 bg-destructive/5 text-destructive"
              : "border-success/20 bg-success/5 text-success"
          }`}
        >
          {message}
        </p>
      ) : null}
    </div>
  );
}
