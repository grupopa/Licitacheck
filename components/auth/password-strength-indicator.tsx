"use client";

import { useMemo } from "react";
import { Check, X } from "lucide-react";

import {
  getPasswordCriteria,
  getPasswordStrengthScore
} from "@/lib/security/password-policy";
import { cn } from "@/lib/utils";

const VISIBLE_CRITERIA_KEYS = [
  "min_length",
  "uppercase",
  "lowercase",
  "number",
  "symbol"
];

export function PasswordStrengthIndicator({
  password,
  email,
  name
}: {
  password: string;
  email?: string;
  name?: string;
}) {
  const criteria = useMemo(
    () => getPasswordCriteria(password, { email, name }),
    [password, email, name]
  );

  const strength = useMemo(
    () => getPasswordStrengthScore(password, { email, name }),
    [password, email, name]
  );

  const visibleCriteria = criteria.filter((c) =>
    VISIBLE_CRITERIA_KEYS.includes(c.key)
  );

  if (!password) {
    return null;
  }

  return (
    <div className="mt-2 space-y-3">
      {/* Strength bar */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <span className="text-xs text-muted-foreground">Força da senha</span>
          {strength.label ? (
            <span
              className={cn(
                "text-xs font-semibold",
                strength.score < 40 && "text-destructive",
                strength.score >= 40 && strength.score < 65 && "text-warning",
                strength.score >= 65 && "text-success"
              )}
            >
              {strength.label}
            </span>
          ) : null}
        </div>
        <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
          <div
            className={cn(
              "h-full rounded-full transition-all duration-300",
              strength.color
            )}
            style={{ width: `${strength.score}%` }}
          />
        </div>
      </div>

      {/* Criteria checklist */}
      <ul className="grid grid-cols-1 gap-1 sm:grid-cols-2">
        {visibleCriteria.map((criterion) => (
          <li
            key={criterion.key}
            className={cn(
              "flex items-center gap-1.5 text-xs transition-colors",
              criterion.met ? "text-success" : "text-muted-foreground"
            )}
          >
            {criterion.met ? (
              <Check className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <X className="h-3.5 w-3.5 shrink-0 opacity-50" />
            )}
            {criterion.label}
          </li>
        ))}
      </ul>
    </div>
  );
}
