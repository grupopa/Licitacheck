const MAX_INT32 = 2_147_483_647;

export function clampEstimatedTotalValueCents(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return null;
  }

  return Math.min(Math.round(value), MAX_INT32);
}
