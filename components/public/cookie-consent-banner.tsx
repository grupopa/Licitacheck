"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { Route } from "next";

// ─── Storage ─────────────────────────────────────────────────────────────────

const STORAGE_KEY = "licitacheck:cookie-consent:v2";
const CHANGE_EVENT = "licitacheck-cookie-consent-change";

// Memoiza o último snapshot para garantir referência estável.
// useSyncExternalStore usa Object.is para comparar snapshots — retornar
// um novo objeto a cada chamada causaria re-renders infinitos.
let _lastRaw: string | null = null;
let _lastSnapshot: CookiePreferences | null = null;

export type CookieCategory = "essential" | "analytics" | "marketing" | "functional";

export interface CookiePreferences {
  /** Always true — essenciais são obrigatórios */
  essential: true;
  analytics: boolean;
  marketing: boolean;
  functional: boolean;
  /** ISO timestamp do consentimento */
  decidedAt: string;
  /** "accepted_all" | "rejected_all" | "customized" */
  decision: "accepted_all" | "rejected_all" | "customized";
}

const DEFAULT_REJECTED: CookiePreferences = {
  essential: true,
  analytics: false,
  marketing: false,
  functional: false,
  decidedAt: "",
  decision: "rejected_all",
};

function loadPreferences(): CookiePreferences | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      _lastRaw = null;
      _lastSnapshot = null;
      return null;
    }
    // Return same reference when content unchanged — required for useSyncExternalStore stability.
    // JSON.parse always creates a new object, so without this cache every snapshot comparison
    // via Object.is would return false, causing infinite re-renders and a crash.
    if (raw === _lastRaw) return _lastSnapshot;
    const parsed = JSON.parse(raw) as CookiePreferences;
    if (typeof parsed.decidedAt !== "string" || !parsed.decidedAt) {
      _lastRaw = null;
      _lastSnapshot = null;
      return null;
    }
    _lastRaw = raw;
    _lastSnapshot = parsed;
    return _lastSnapshot;
  } catch {
    return null;
  }
}

function savePreferences(prefs: Omit<CookiePreferences, "decidedAt" | "essential">): void {
  const full: CookiePreferences = {
    ...prefs,
    essential: true,
    decidedAt: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(full));
  } catch {
    // localStorage pode estar bloqueado em modo restrito; segue sem persistir.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

// ─── Store hook ───────────────────────────────────────────────────────────────

let _serverSnapshot: CookiePreferences | null = null;

function subscribe(cb: () => void) {
  if (typeof window === "undefined") return () => undefined;
  window.addEventListener("storage", cb);
  window.addEventListener(CHANGE_EVENT, cb);
  return () => {
    window.removeEventListener("storage", cb);
    window.removeEventListener(CHANGE_EVENT, cb);
  };
}

export function useCookiePreferences(): CookiePreferences | null {
  return useSyncExternalStore(subscribe, loadPreferences, () => _serverSnapshot);
}

/** Retorna true se a categoria foi consentida */
export function hasCookieConsent(category: Exclude<CookieCategory, "essential">): boolean {
  if (typeof window === "undefined") return false;
  const prefs = loadPreferences();
  if (!prefs) return false;
  return prefs[category] === true;
}

// ─── Textos ───────────────────────────────────────────────────────────────────

const CATEGORIES: {
  key: Exclude<CookieCategory, "essential">;
  label: string;
  description: string;
}[] = [
  {
    key: "functional",
    label: "Funcionalidade",
    description:
      "Permitem salvar preferências como tema, layout de sidebar e configurações de visualização entre sessões.",
  },
  {
    key: "analytics",
    label: "Desempenho e análise",
    description:
      "Ajudam a entender como a plataforma é utilizada para melhorar estabilidade, desempenho e usabilidade. Nenhum dado é compartilhado com terceiros para fins publicitários.",
  },
  {
    key: "marketing",
    label: "Comunicação e marketing",
    description:
      "Permitem personalizar comunicações e, se habilitados, integrar com ferramentas de análise de campanhas. Apenas utilizados com seu consentimento explícito.",
  },
];

// ─── Componente principal ─────────────────────────────────────────────────────

export function CookieConsentBanner() {
  const prefs = useCookiePreferences();

  // Mostra o banner apenas enquanto o usuário não tiver decidido
  const [visible, setVisible] = useState(false);
  const [showPrefs, setShowPrefs] = useState(false);
  const [customPrefs, setCustomPrefs] = useState({
    functional: false,
    analytics: false,
    marketing: false,
  });

  useEffect(() => {
    // Hidrata após montagem para evitar mismatch SSR/CSR
    setVisible(prefs === null);
  }, [prefs]);

  if (!visible) return null;

  function acceptAll() {
    savePreferences({ functional: true, analytics: true, marketing: true, decision: "accepted_all" });
    setVisible(false);
  }

  function rejectAll() {
    savePreferences({ functional: false, analytics: false, marketing: false, decision: "rejected_all" });
    setVisible(false);
  }

  function saveCustom() {
    savePreferences({ ...customPrefs, decision: "customized" });
    setVisible(false);
  }

  return (
    <>
      {/* Overlay escuro quando painel de preferências está aberto */}
      {showPrefs && (
        <div
          className="fixed inset-0 z-[119] bg-black/60 backdrop-blur-sm"
          aria-hidden="true"
        />
      )}

      {/* Painel de preferências granulares */}
      {showPrefs && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Preferências de cookies"
          className="fixed inset-x-0 bottom-0 z-[121] sm:inset-auto sm:bottom-6 sm:left-1/2 sm:-translate-x-1/2 sm:w-full sm:max-w-lg"
        >
          <div className="rounded-t-2xl sm:rounded-2xl border border-[#1F2A44]/30 bg-background p-5 text-foreground shadow-2xl">
            <h2 className="text-base font-semibold text-[#F1F5F9]">Preferências de cookies</h2>
            <p className="mt-1 text-sm text-[#94A3B8]">
              Cookies essenciais são sempre ativos. Configure as demais categorias conforme sua preferência.
            </p>

            <div className="mt-4 divide-y divide-[#1F2A44]/40">
              {/* Essenciais — sempre ativos */}
              <div className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="text-sm font-medium text-[#E2E8F0]">Essenciais</p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    Necessários para autenticação, segurança e funcionamento da plataforma. Não podem ser desativados.
                  </p>
                </div>
                <span className="mt-0.5 shrink-0 rounded-full bg-[#14532D]/60 px-2.5 py-0.5 text-xs font-semibold text-[#4ADE80]">
                  Sempre ativo
                </span>
              </div>

              {/* Categorias opcionais */}
              {CATEGORIES.map(({ key, label, description }) => (
                <div key={key} className="flex items-start justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-[#E2E8F0]">{label}</p>
                    <p className="mt-0.5 text-xs text-muted-foreground">{description}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={customPrefs[key]}
                    onClick={() =>
                      setCustomPrefs((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                      customPrefs[key] ? "bg-amber-500 hover:bg-amber-600" : "bg-[#334155]"
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                        customPrefs[key] ? "left-[calc(100%-18px)]" : "left-0.5"
                      }`}
                    />
                    <span className="sr-only">{customPrefs[key] ? "Ativo" : "Inativo"}</span>
                  </button>
                </div>
              ))}
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={saveCustom}
                className="flex-1 rounded-lg bg-amber-500 hover:bg-amber-600 px-4 py-2 text-sm font-semibold text-foreground transition hover:bg-amber-400 hover:bg-amber-500"
              >
                Salvar preferências
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="flex-1 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-[#E2E8F0] transition hover:bg-white/10"
              >
                Aceitar todos
              </button>
              <button
                type="button"
                onClick={rejectAll}
                className="flex-1 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-[#94A3B8] transition hover:bg-white/10"
              >
                Rejeitar não essenciais
              </button>
            </div>

            <p className="mt-3 text-center text-xs text-[#475569]">
              Veja nossa{" "}
              <Link
                href={"/politica-de-cookies" as Route}
                className="underline hover:text-blue-400 dark:text-blue-300"
                onClick={() => setShowPrefs(false)}
              >
                Política de Cookies
              </Link>{" "}
              e{" "}
              <Link
                href={"/politica-de-privacidade" as Route}
                className="underline hover:text-blue-400 dark:text-blue-300"
                onClick={() => setShowPrefs(false)}
              >
                Política de Privacidade
              </Link>
              .
            </p>
          </div>
        </div>
      )}

      {/* Banner principal — exibido quando preferências ainda não foram configuradas */}
      {!showPrefs && (
        <div className="fixed inset-x-0 bottom-0 z-[120] px-3 pb-3 sm:px-5 sm:pb-5">
          <div className="mx-auto flex max-w-5xl flex-col gap-4 rounded-[14px] border border-[#1F2A44]/20 bg-background p-4 text-foreground shadow-[0_24px_80px_-42px_rgba(2,6,23,0.95)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
            <p className="max-w-3xl text-sm leading-6 text-muted-foreground">
              Utilizamos cookies essenciais para o funcionamento da plataforma. Com sua autorização,
              também usamos cookies funcionais e de análise para melhorar sua experiência. Você pode
              personalizar suas preferências ou rever sua escolha a qualquer momento.{" "}
              <Link
                href={"/politica-de-cookies" as Route}
                className="underline hover:text-blue-400 dark:text-blue-300"
              >
                Saiba mais
              </Link>
              .
            </p>
            <div className="flex shrink-0 flex-col gap-2 sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={rejectAll}
                className="h-10 rounded-[8px] border border-white/15 px-4 text-sm font-semibold text-[#94A3B8] transition hover:bg-white/10"
              >
                Recusar não essenciais
              </button>
              <button
                type="button"
                onClick={() => setShowPrefs(true)}
                className="h-10 rounded-[8px] border border-white/15 px-4 text-sm font-semibold text-[#E2E8F0] transition hover:bg-white/10"
              >
                Configurar preferências
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="h-10 rounded-[8px] bg-amber-500 hover:bg-amber-600 px-4 text-sm font-semibold text-foreground transition hover:bg-amber-400 hover:bg-amber-500"
              >
                Aceitar todos
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

// ─── Botão flutuante para rever preferências ──────────────────────────────────

export function CookiePreferencesRevoke() {
  const prefs = useCookiePreferences();
  const [open, setOpen] = useState(false);
  const [customPrefs, setCustomPrefs] = useState({
    functional: prefs?.functional ?? false,
    analytics: prefs?.analytics ?? false,
    marketing: prefs?.marketing ?? false,
  });

  // Sincroniza quando prefs mudam
  useEffect(() => {
    if (prefs) {
      setCustomPrefs({
        functional: prefs.functional,
        analytics: prefs.analytics,
        marketing: prefs.marketing,
      });
    }
  }, [prefs]);

  // Só aparece quando o usuário já tomou uma decisão
  if (!prefs || !prefs.decidedAt) return null;

  function save() {
    savePreferences({ ...customPrefs, decision: "customized" });
    setOpen(false);
  }

  return (
    <>
      {open && (
        <div className="fixed inset-0 z-[119] bg-black/60 backdrop-blur-sm" aria-hidden="true" />
      )}

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Rever preferências de cookies"
          className="fixed inset-x-4 bottom-4 z-[121] mx-auto max-w-lg rounded-2xl border border-[#1F2A44]/30 bg-background p-5 text-foreground shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#F1F5F9]">Preferências de cookies</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-muted-foreground hover:text-[#E2E8F0]"
              aria-label="Fechar"
            >
              ✕
            </button>
          </div>

          <div className="mt-3 divide-y divide-[#1F2A44]/40">
            <div className="flex items-center justify-between gap-3 py-3">
              <p className="text-sm text-[#E2E8F0]">Essenciais</p>
              <span className="text-xs font-semibold text-[#4ADE80]">Sempre ativo</span>
            </div>
            {CATEGORIES.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-3 py-3">
                <p className="text-sm text-[#E2E8F0]">{label}</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={customPrefs[key]}
                  onClick={() => setCustomPrefs((p) => ({ ...p, [key]: !p[key] }))}
                  className={`relative h-5 w-9 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B] ${
                    customPrefs[key] ? "bg-amber-500 hover:bg-amber-600" : "bg-[#334155]"
                  }`}
                >
                  <span
                    className={`absolute top-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${
                      customPrefs[key] ? "left-[calc(100%-18px)]" : "left-0.5"
                    }`}
                  />
                  <span className="sr-only">{customPrefs[key] ? "Ativo" : "Inativo"}</span>
                </button>
              </div>
            ))}
          </div>

          <div className="mt-4 flex gap-2">
            <button
              type="button"
              onClick={save}
              className="flex-1 rounded-lg bg-amber-500 hover:bg-amber-600 px-4 py-2 text-sm font-semibold text-foreground hover:bg-amber-400 hover:bg-amber-500"
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-[#E2E8F0] hover:bg-white/10"
            >
              Cancelar
            </button>
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setOpen(true)}
        title="Rever preferências de cookies"
        aria-label="Rever preferências de cookies"
        className="fixed bottom-4 left-4 z-[100] rounded-full bg-[#1E293B] p-2.5 text-[#94A3B8] shadow-lg ring-1 ring-white/10 transition hover:bg-[#334155] hover:text-[#E2E8F0]"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M12 22c5.523 0 10-4.477 10-10S17.523 2 12 2 2 6.477 2 12s4.477 10 10 10z" />
          <path d="M12 8v4" />
          <path d="M12 16h.01" />
        </svg>
      </button>
    </>
  );
}
