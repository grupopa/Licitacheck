"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import type { Route } from "next";
import { Info, X } from "lucide-react";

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

const _serverSnapshot: CookiePreferences | null = null;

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
          <div className="rounded-t-2xl sm:rounded-2xl border border-neutral-200 bg-neutral-50 p-5 text-neutral-900 shadow-2xl">
            <h2 className="text-base font-semibold text-neutral-900">Preferências de cookies</h2>
            <p className="mt-1 text-sm text-neutral-500">
              Cookies essenciais são sempre ativos. Configure as demais categorias conforme sua preferência.
            </p>

            <div className="mt-4 divide-y divide-border">
              {/* Essenciais — sempre ativos */}
              <div className="flex items-start justify-between gap-4 py-3">
                <div>
                  <p className="text-sm font-medium text-neutral-900">Essenciais</p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Necessários para autenticação, segurança e funcionamento da plataforma. Não podem ser desativados.
                  </p>
                </div>
                <span className="mt-0.5 shrink-0 rounded-full bg-success/20 border border-success/30 px-2.5 py-0.5 text-xs font-semibold text-success">
                  Sempre ativo
                </span>
              </div>

              {/* Categorias opcionais */}
              {CATEGORIES.map(({ key, label, description }) => (
                <div key={key} className="flex items-start justify-between gap-4 py-3">
                  <div>
                    <p className="text-sm font-medium text-neutral-900">{label}</p>
                    <p className="mt-0.5 text-xs text-neutral-500">{description}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={customPrefs[key]}
                    onClick={() =>
                      setCustomPrefs((prev) => ({ ...prev, [key]: !prev[key] }))
                    }
                    className={`relative mt-0.5 h-5 w-9 shrink-0 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                      customPrefs[key] ? "bg-primary hover:bg-primary/80" : "bg-neutral-100"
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
                className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
              >
                Salvar preferências
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
              >
                Aceitar todos
              </button>
              <button
                type="button"
                onClick={rejectAll}
                className="flex-1 rounded-lg border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-500 transition hover:bg-neutral-100/40"
              >
                Rejeitar não essenciais
              </button>
            </div>

            <p className="mt-3 text-center text-xs text-neutral-500">
              Veja nossa{" "}
              <Link
                href={"/politica-de-cookies" as Route}
                className="underline hover:text-primary"
                onClick={() => setShowPrefs(false)}
              >
                Política de Cookies
              </Link>{" "}
              e{" "}
              <Link
                href={"/politica-de-privacidade" as Route}
                className="underline hover:text-primary"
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
        <div className="fixed inset-x-0 bottom-0 z-[120] px-3 pb-3 sm:px-5 sm:pb-5" role="dialog" aria-label="Consentimento de cookies">
          <div className="mx-auto flex max-h-[46vh] max-w-5xl flex-col gap-3 overflow-y-auto rounded-[14px] border border-neutral-200 bg-neutral-50 p-4 text-neutral-900 shadow-[0_24px_80px_-42px_rgba(2,6,23,0.95)] sm:max-h-none sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:p-5">
            <p className="max-w-3xl text-sm leading-5 text-neutral-500 sm:leading-6">
              Utilizamos cookies essenciais para o funcionamento da plataforma. Com sua autorização,
              também usamos cookies funcionais e de análise para melhorar sua experiência.{" "}
              <Link
                href={"/politica-de-cookies" as Route}
                className="underline hover:text-primary"
              >
                Saiba mais
              </Link>
              .
            </p>
            <div className="grid shrink-0 grid-cols-2 gap-2 sm:flex sm:flex-row sm:items-center">
              <button
                type="button"
                onClick={rejectAll}
                className="col-span-1 h-9 rounded-[8px] border border-neutral-200 px-4 text-sm font-semibold text-neutral-500 transition hover:bg-neutral-100/40 sm:h-10"
              >
                Recusar não essenciais
              </button>
              <button
                type="button"
                onClick={() => setShowPrefs(true)}
                className="col-span-1 h-9 rounded-[8px] border border-neutral-200 px-4 text-sm font-semibold text-neutral-900 transition hover:bg-neutral-100/40 sm:h-10"
              >
                Configurar preferências
              </button>
              <button
                type="button"
                onClick={acceptAll}
                className="col-span-2 h-9 rounded-[8px] bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90 sm:h-10"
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
          className="fixed inset-x-4 bottom-4 z-[121] mx-auto max-w-lg rounded-2xl border border-neutral-200 bg-neutral-50 p-5 text-neutral-900 shadow-2xl"
        >
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-neutral-900">Preferências de cookies</h2>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 transition-colors"
              aria-label="Fechar"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>

          <div className="mt-3 divide-y divide-border">
            <div className="flex items-center justify-between gap-3 py-3">
              <p className="text-sm font-medium text-neutral-900">Essenciais</p>
              <span className="text-xs font-semibold text-success">Sempre ativo</span>
            </div>
            {CATEGORIES.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between gap-3 py-3">
                <p className="text-sm text-neutral-900">{label}</p>
                <button
                  type="button"
                  role="switch"
                  aria-checked={customPrefs[key]}
                  onClick={() => setCustomPrefs((p) => ({ ...p, [key]: !p[key] }))}
                  className={`relative h-5 w-9 rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                    customPrefs[key] ? "bg-primary hover:bg-primary/80" : "bg-neutral-100"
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
              className="flex-1 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground transition hover:bg-primary/90"
            >
              Salvar
            </button>
            <button
              type="button"
              onClick={() => setOpen(false)}
              className="rounded-lg border border-neutral-200 px-4 py-2 text-sm font-semibold text-neutral-500 transition hover:bg-neutral-100/40"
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
        className="fixed bottom-4 left-4 z-[100] rounded-full bg-neutral-100 p-2.5 text-secondary-foreground shadow-lg transition hover:bg-neutral-100/80 hover:text-neutral-900"
      >
        <Info className="h-[18px] w-[18px]" aria-hidden="true" />
      </button>
    </>
  );
}
