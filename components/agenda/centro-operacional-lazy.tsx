"use client";

import dynamic from "next/dynamic";
import type { ComponentProps } from "react";

const CentroOperacionalInner = dynamic(
  () => import("@/components/centro-operacional/centro-operacional").then(m => m.CentroOperacional),
  {
    loading: () => (
      <div className="flex h-[60vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-primary border-t-transparent" />
      </div>
    ),
    ssr: false,
  }
);

export function CentroOperacionalLazy(props: ComponentProps<typeof CentroOperacionalInner>) {
  return <CentroOperacionalInner {...props} />;
}
