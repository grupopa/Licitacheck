import Image from "next/image";

import { cn } from "@/lib/utils";

const LICITACHECK_MARK_SRC = "/brand/licitacheck-mark.png";
const LICITACHECK_BLUE = "#052B67";
const LICITACHECK_MARK_SIZE = 40;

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
        width={LICITACHECK_MARK_SIZE}
        height={LICITACHECK_MARK_SIZE}
        quality={100}
        unoptimized={true}
        className="h-full w-full object-contain"
        sizes="40px"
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
  const wordmarkColor = tone === "light" ? "#FFFFFF" : LICITACHECK_BLUE;

  return (
    <span
      className={cn("inline-flex items-center gap-3", className)}
      aria-label="LicitaCheck"
    >
      <LicitacheckMark className={cn("h-10 w-10", markClassName)} />
      <span
        className={cn(
          "text-[1.5rem] font-semibold leading-none tracking-normal",
          wordmarkClassName
        )}
        style={{ color: wordmarkColor }}
      >
        LicitaCheck
      </span>
    </span>
  );
}
