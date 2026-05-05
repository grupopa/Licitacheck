import { cn } from "@/lib/utils";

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
        "inline-flex items-center justify-center rounded-xl bg-[#2563EB]",
        "h-10 w-10 shrink-0",
        className
      )}
      aria-label="LicitaCheck"
      role="img"
    >
      <svg
        viewBox="0 0 24 24"
        className="h-5 w-5 text-white"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <polyline points="20 6 9 17 4 12" />
      </svg>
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
