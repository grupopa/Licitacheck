"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { Bell, LogOut, ShieldCheck, UserRound } from "lucide-react";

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
  isAdmin
}: {
  userName: string;
  isAdmin: boolean;
}) {
  const router = useRouter();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);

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
    <div ref={containerRef} className="relative">
      <button
        type="button"
        className="inline-flex h-12 w-12 items-center justify-center rounded-full border border-[#D7DEEA] bg-white text-sm text-[#0B0F1A] shadow-sm transition hover:bg-[#F8FAFC]"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Abrir menu da conta"
        onClick={() => setOpen((current) => !current)}
      >
        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#EFF6FF] text-sm font-semibold text-[#2563EB]">
          {initials}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 top-[calc(100%+8px)] z-50 w-64 rounded-xl border border-[#E5E7EB] bg-white p-2 shadow-lg"
        >
          <p className="px-2 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9CA3AF]">
            Minha conta
          </p>

          <div className="mt-1 space-y-1">
            <Link
              href="/account"
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-[#0B0F1A] transition hover:bg-[#F8FAFC]"
              onClick={() => setOpen(false)}
            >
              <UserRound className="h-4 w-4 text-[#64748B]" />
              Meu perfil
            </Link>

            <Link
              href="/notifications"
              className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-[#0B0F1A] transition hover:bg-[#F8FAFC]"
              onClick={() => setOpen(false)}
            >
              <Bell className="h-4 w-4 text-[#64748B]" />
              Notificações
            </Link>

            {isAdmin ? (
              <Link
                href="/admin"
                className="flex items-center gap-2 rounded-lg px-2 py-2 text-sm text-[#0B0F1A] transition hover:bg-[#F8FAFC]"
                onClick={() => setOpen(false)}
              >
                <ShieldCheck className="h-4 w-4 text-[#64748B]" />
                Painel admin
              </Link>
            ) : null}

            <button
              type="button"
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-left text-sm text-[#B91C1C] transition hover:bg-[#FEF2F2]"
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
