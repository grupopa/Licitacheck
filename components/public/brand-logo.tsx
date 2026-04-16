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
    <svg
      viewBox="0 0 88 88"
      role="img"
      aria-label="Licitacheck"
      className={cn("h-10 w-10 shrink-0", className)}
    >
      <defs>
        <linearGradient id="lc-accent-gradient" x1="16" y1="12" x2="76" y2="74" gradientUnits="userSpaceOnUse">
          <stop stopColor="#3B82F6" />
          <stop offset="1" stopColor="#1D4ED8" />
        </linearGradient>
      </defs>
      <rect x="10" y="10" width="68" height="68" rx="16" fill="#0A1223" />
      <path
        d="M24 20c0-2.2 1.8-4 4-4h12v44h24v12H28c-2.2 0-4-1.8-4-4V20Z"
        fill="#E2E8F0"
      />
      <path
        d="M40 16h24c2.2 0 4 1.8 4 4v11L50 49l-12-12h14l16-16H40V16Zm14 56V54l14-14v28c0 2.2-1.8 4-4 4H54Z"
        fill="url(#lc-accent-gradient)"
      />
      <path d="m31 40 9 9 20-20" fill="none" stroke="#3B82F6" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function LicitacheckLogo({
  className,
  tone = "dark",
  markClassName,
  wordmarkClassName
}: LicitacheckLogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-3", className)} aria-label="Licitacheck">
      <LicitacheckMark className={cn("h-10 w-10", markClassName)} />
      <span
        className={cn(
          "text-[2rem] font-semibold leading-none tracking-[-0.02em]",
          tone === "light" ? "text-[#E2E8F0]" : "text-[#1E293B]",
          wordmarkClassName
        )}
      >
        LicitaCheck
      </span>
    </span>
  );
}
