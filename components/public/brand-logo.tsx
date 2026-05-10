import Image from "next/image";

import { cn } from "@/lib/utils";

const LICITACHECK_MARK_SRC = "/brand/licitacheck-mark.png";

type LicitacheckLogoProps = {
  className?: string;
  tone?: "dark" | "light";
  markClassName?: string;
  wordmarkClassName?: string;
};

type LicitacheckMarkProps = {
  className?: string;
};

export function LicitacheckMark({ className }: LicitacheckMarkProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center justify-center",
        "h-10 w-10 shrink-0",
        className
      )}
      aria-label="LicitaCheck"
      role="img"
    >
      <Image
        src={LICITACHECK_MARK_SRC}
        alt=""
        width={1024}
        height={1024}
        className="h-full w-full object-contain"
        sizes="80px"
      />
    </span>
  );
}

export function LicitacheckLogo({
  className,
  tone = "dark",
  markClassName,
  wordmarkClassName
}: LicitacheckLogoProps) {
  return (
    <span
      className={cn("inline-flex items-center gap-3", className)}
      aria-label="LicitaCheck"
    >
      <LicitacheckMark className={cn("h-10 w-10", markClassName)} />
      <span
        className={cn(
          "text-[1.5rem] font-semibold leading-none tracking-tight",
          wordmarkClassName
        )}
      >
        <span className={tone === "light" ? "text-white" : "text-[#0A2540]"}>
          Licita
        </span>
        <span className="text-[#2563EB]">Check</span>
      </span>
    </span>
  );
}
