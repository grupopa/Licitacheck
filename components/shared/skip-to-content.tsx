"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export function SkipToContent() {
  const pathname = usePathname();
  const ref = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    ref.current?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <a
      ref={ref}
      href="#main-content"
      className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[100] focus:rounded-lg focus:bg-primary focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg focus:outline-none"
    >
      Pular para o conteúdo principal
    </a>
  );
}
