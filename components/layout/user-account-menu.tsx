"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { cn } from "@/lib/utils";

function getInitials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function UserAccountMenu({
  userName,
  isAdmin,
  theme = "light"
}: {
  userName: string;
  isAdmin: boolean;
  theme?: "light" | "dark";
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const isDark = theme === "dark";

  const initials = useMemo(() => getInitials(userName), [userName]);

  useEffect(() => {
    function closeOnOutside(event: MouseEvent | TouchEvent) {
      if (!containerRef.current) {
        return;
      }

      const target = event.target;
      if (target instanceof Node && !containerRef.current.contains(target)) {
        setOpen(false);
      }
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    window.addEventListener("mousedown", closeOnOutside);
    window.addEventListener("touchstart", closeOnOutside);
    window.addEventListener("keydown", closeOnEscape);

    return () => {
      window.removeEventListener("mousedown", closeOnOutside);
      window.removeEventListener("touchstart", closeOnOutside);
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  async function handleLogout() {
    await fetch("/api/auth/logout", {
      method: "POST"
    });

    setOpen(false);
    router.push("/login");
    router.refresh();
  }

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        className={cn(
          "inline-flex h-12 w-12 items-center justify-center rounded-full border text-sm shadow-sm transition",
          isDark
            ? "border-[#2B3A55] bg-[#0F172A] text-[#E2E8F0] hover:bg-[#111C31]"
            : "border-[#D7DEEA] bg-white text-[#0B0F1A] hover:bg-[#F8FAFC]"
        )}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Abrir menu da conta"
        onClick={() => setOpen((current) => !current)}
      >
        <span
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-full text-sm font-semibold",
            isDark ? "bg-[#1E3A8A]/35 text-[#93C5FD]" : "bg-[#EFF6FF] text-[#2563EB]"
          )}
        >
          {initials}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          className={cn(
            "absolute right-0 top-[calc(100%+8px)] z-50 w-[min(16rem,calc(100vw-2rem))] rounded-xl border p-2 shadow-lg",
            isDark ? "border-[#2B3A55] bg-[#0F172A]" : "border-[#E5E7EB] bg-white"
          )}
        >
          <p className={cn("px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]", isDark ? "text-[#94A3B8]" : "text-[#9CA3AF]")}>
            Minha conta
          </p>

          <div className="mt-1 space-y-1">
            <Link
              href="/account"
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-2 text-sm transition",
                isDark ? "text-[#E2E8F0] hover:bg-[#111C31]" : "text-[#0B0F1A] hover:bg-[#F8FAFC]"
              )}
              onClick={() => setOpen(false)}
            >
              <UserRound className={cn("h-4 w-4", isDark ? "text-[#94A3B8]" : "text-[#64748B]")} />
              Meu perfil
            </Link>

            <Link
              href="/notifications"
              className={cn(
                "flex items-center gap-2 rounded-lg px-2 py-2 text-sm transition",
                isDark ? "text-[#E2E8F0] hover:bg-[#111C31]" : "text-[#0B0F1A] hover:bg-[#F8FAFC]"
              )}
              onClick={() => setOpen(false)}
            >
              <Bell className={cn("h-4 w-4", isDark ? "text-[#94A3B8]" : "text-[#64748B]")} />
              Notificações
            </Link>

            {isAdmin ? (
              <Link
                href="/admin"
                className={cn(
                  "flex items-center gap-2 rounded-lg px-2 py-2 text-sm transition",
                  isDark ? "text-[#E2E8F0] hover:bg-[#111C31]" : "text-[#0B0F1A] hover:bg-[#F8FAFC]"
                )}
                onClick={() => setOpen(false)}
              >
                <ShieldCheck className={cn("h-4 w-4", isDark ? "text-[#94A3B8]" : "text-[#64748B]")} />
                Painel admin
              </Link>
            ) : null}

            <button
              type="button"
              className={cn(
                "flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm transition",
                isDark ? "text-[#FCA5A5] hover:bg-[#3F1D24]" : "text-[#B91C1C] hover:bg-[#FEF2F2]"
              )}
              onClick={() => {
                void handleLogout();
              }}
            >
              <LogOut className="h-4 w-4" />
              Sair
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
