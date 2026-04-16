import { createHash } from "node:crypto";

function stableHashStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => stableHashStringify(item)).join(",")}]`;
  }

  const entries = Object.entries(value as Record<string, unknown>)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableHashStringify(item)}`);

  return `{${entries.join(",")}}`;
}

export function buildAiInputHash(value: unknown) {
  return createHash("sha256").update(stableHashStringify(value)).digest("hex");
}
