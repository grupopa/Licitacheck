import Image from "next/image";

import { cn } from "@/lib/utils";

const LICITACHECK_MARK_SRC = "/brand/licitacheck-mark.png";
const LICITACHECK_BLUE = "#052B67";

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
        <span
          style={tone === "light" ? undefined : { color: LICITACHECK_BLUE }}
          className={tone === "light" ? "text-white" : undefined}
        >
          Licita
        </span>
        <span
          style={tone === "light" ? undefined : { color: LICITACHECK_BLUE }}
          className={tone === "light" ? "text-[#FDB515]" : undefined}
        >
          Check
        </span>
      </span>
    </span>
  );
}
