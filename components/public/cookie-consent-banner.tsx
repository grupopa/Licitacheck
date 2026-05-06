"use client";

import Link from "next/link";
import type { Route } from "next";
import { usePathname } from "next/navigation";
import { useSyncExternalStore } from "react";

const COOKIE_CONSENT_STORAGE_KEY = "licitacheck:cookie-consent:v1";
const COOKIE_CONSENT_CHANGE_EVENT = "licitacheck-cookie-consent-change";
const PUBLIC_COOKIE_PATHS = new Set([
  "/",
  "/login",
  "/register",
  "/forgot-password",
  "/pricing",
  "/contato",
  "/termos",
  "/termos-de-uso",
  "/privacidade",
  "/politica-de-privacidade",
  "/admin-login"
]);

function isPublicCookiePath(pathname: string) {
  return (
    PUBLIC_COOKIE_PATHS.has(pathname) ||
    pathname.startsWith("/verify-email") ||
    pathname.startsWith("/reset-password")
  );
}

type CookieConsentSnapshot = "unknown" | "accepted" | "declined" | "unset";
let fallbackConsentChoice: CookieConsentSnapshot = "unset";

function normalizeConsentChoice(value: string | null): CookieConsentSnapshot {
  return value === "accepted" || value === "declined" ? value : "unset";
}

function getConsentSnapshot(): CookieConsentSnapshot {
  if (typeof window === "undefined") {
    return "unknown";
  }

  try {
    return normalizeConsentChoice(window.localStorage.getItem(COOKIE_CONSENT_STORAGE_KEY));
  } catch {
    return fallbackConsentChoice;
  }
}

function getServerConsentSnapshot(): CookieConsentSnapshot {
  return "unknown";
}

function subscribeToConsentChanges(onStoreChange: () => void) {
  if (typeof window === "undefined") {
    return () => undefined;
  }

  window.addEventListener("storage", onStoreChange);
  window.addEventListener(COOKIE_CONSENT_CHANGE_EVENT, onStoreChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(COOKIE_CONSENT_CHANGE_EVENT, onStoreChange);
  };
}

export function CookieConsentBanner() {
  const pathname = usePathname();
  const consentChoice = useSyncExternalStore(
    subscribeToConsentChanges,
    getConsentSnapshot,
    getServerConsentSnapshot
  );
  const visible = isPublicCookiePath(pathname) && consentChoice === "unset";

  function saveChoice(choice: "accepted" | "declined") {
    fallbackConsentChoice = choice;

    try {
      window.localStorage.setItem(COOKIE_CONSENT_STORAGE_KEY, choice);
    } catch {
      // localStorage can be unavailable in hardened browser modes; the banner can simply close.
    }

    window.dispatchEvent(new Event(COOKIE_CONSENT_CHANGE_EVENT));
  }

  if (!visible) {
    return null;
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-[120] px-3 pb-3 sm:px-5 sm:pb-5">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 rounded-[14px] border border-[#1F2A44]/20 bg-[#07111F] p-4 text-white shadow-[0_24px_80px_-42px_rgba(2,6,23,0.95)] sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <p className="max-w-3xl text-sm leading-6 text-[#D6DEE8]">
          Utilizamos cookies essenciais para o funcionamento da plataforma e, quando autorizado,
          cookies de melhoria para entender o uso do site. Você pode aceitar ou recusar cookies não
          essenciais. Saiba mais em nossa Política de Privacidade.
        </p>
        <div className="flex flex-col gap-2 sm:min-w-[330px] sm:flex-row sm:justify-end">
          <button
            type="button"
            onClick={() => saveChoice("declined")}
            className="h-10 rounded-[8px] border border-white/15 px-4 text-sm font-semibold text-[#E2E8F0] transition hover:bg-white/10"
          >
            Recusar
          </button>
          <Link
            href={"/politica-de-privacidade" as Route}
            className="inline-flex h-10 items-center justify-center rounded-[8px] border border-white/15 px-4 text-sm font-semibold text-[#E2E8F0] transition hover:bg-white/10"
          >
            Ver Política de Privacidade
          </Link>
          <button
            type="button"
            onClick={() => saveChoice("accepted")}
            className="h-10 rounded-[8px] bg-[#F59E0B] px-4 text-sm font-semibold text-[#111827] transition hover:bg-[#FBBF24]"
          >
            Aceitar
          </button>
        </div>
      </div>
    </div>
  );
}
