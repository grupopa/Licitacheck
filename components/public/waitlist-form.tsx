"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, CheckCircle2, Loader2, Users } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type WaitlistState = "idle" | "submitting" | "success" | "error";

interface WaitlistFormProps {
  /** Compact variant for header/CTA sections */
  variant?: "default" | "compact";
  /** Show position counter below form */
  showCounter?: boolean;
}

export function WaitlistForm({ variant = "default", showCounter = true }: WaitlistFormProps) {
  const router = useRouter();
  const [state, setState] = useState<WaitlistState>("idle");
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [company, setCompany] = useState("");
  const [position, setPosition] = useState<number | null>(null);
  const [errorMessage, setErrorMessage] = useState("");

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (state === "submitting") return;

    setState("submitting");
    setErrorMessage("");

    try {
      const res = await fetch("/api/waitlist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, name: name || undefined, company: company || undefined })
      });

      const data = await res.json();

      if (!res.ok) {
        setErrorMessage(data.error || "Algo deu errado. Tente novamente.");
        setState("error");
        return;
      }

      setPosition(data.position ?? null);
      setState("success");
      router.push("/pricing");
    } catch {
      setErrorMessage("Erro de conexão. Tente novamente.");
      setState("error");
    }
  }

  if (state === "success") {
    return (
      <div className="text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
          <CheckCircle2 className="h-8 w-8 text-green-600" />
        </div>
        <h3 className="text-xl font-bold text-foreground">Tudo certo!</h3>
        <p className="mt-2 text-muted-foreground">
          Continue para escolher seu plano e começar o teste grátis.
        </p>
      </div>
    );
  }

  if (variant === "compact") {
    return (
      <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-3 w-full max-w-md mx-auto">
        <input
          type="text"
          name="website"
          tabIndex={-1}
          autoComplete="off"
          className="absolute -left-[9999px] opacity-0"
          aria-hidden="true"
        />
        <Input
          type="email"
          placeholder="Seu melhor e-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="flex-1 h-12"
          disabled={state === "submitting"}
        />
        <Button
          type="submit"
          disabled={state === "submitting"}
          className="h-12 px-8 bg-blue-600 text-white hover:bg-blue-700"
        >
          {state === "submitting" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <>
              Avise-me sobre novidades
              <ArrowRight className="h-4 w-4" />
            </>
          )}
        </Button>
        {state === "error" && (
          <p className="text-sm text-red-600 sm:col-span-2">{errorMessage}</p>
        )}
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="mx-auto w-full max-w-lg space-y-4">
      <input
        type="text"
        name="website"
        tabIndex={-1}
        autoComplete="off"
        className="absolute -left-[9999px] opacity-0"
        aria-hidden="true"
      />

      <div>
        <label htmlFor="waitlist-email" className="sr-only">
          E-mail
        </label>
        <Input
          id="waitlist-email"
          type="email"
          placeholder="Seu melhor e-mail"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
          className="h-12 text-base"
          disabled={state === "submitting"}
        />
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label htmlFor="waitlist-name" className="sr-only">
            Nome
          </label>
          <Input
            id="waitlist-name"
            type="text"
            placeholder="Seu nome (opcional)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="h-12 text-base"
            disabled={state === "submitting"}
          />
        </div>
        <div>
          <label htmlFor="waitlist-company" className="sr-only">
            Empresa
          </label>
          <Input
            id="waitlist-company"
            type="text"
            placeholder="Sua empresa (opcional)"
            value={company}
            onChange={(e) => setCompany(e.target.value)}
            className="h-12 text-base"
            disabled={state === "submitting"}
          />
        </div>
      </div>

      <Button
        type="submit"
        disabled={state === "submitting"}
        size="lg"
        className="w-full h-12 text-base bg-blue-600 text-white hover:bg-blue-700"
      >
        {state === "submitting" ? (
          <Loader2 className="h-5 w-5 animate-spin" />
        ) : (
          <>
            Entrar na lista de espera
            <ArrowRight className="h-4 w-4" />
          </>
        )}
      </Button>

      {state === "error" && (
        <p className="text-sm text-center text-red-600">{errorMessage}</p>
      )}

      {showCounter && (
        <p className="text-sm text-center text-muted-foreground">
          Sem compromisso. Você será o primeiro a saber quando lançarmos.
        </p>
      )}
    </form>
  );
}
