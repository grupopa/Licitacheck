import { Prisma } from "@prisma/client";

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Object.prototype.toString.call(value) === "[object Object]";
}

function serializeNestedJsonValue(value: unknown): Prisma.InputJsonValue | null {
  if (value === null) {
    return null;
  }

  if (
    typeof value === "string" ||
    typeof value === "number" ||
    typeof value === "boolean"
  ) {
    return value;
  }

  if (typeof value === "bigint") {
    return value.toString();
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (Array.isArray(value)) {
    return value.map((item) => serializeNestedJsonValue(item)) as Prisma.InputJsonArray;
  }

  if (!isPlainObject(value)) {
    return String(value);
  }

  const entries = Object.entries(value)
    .filter(([, entryValue]) => entryValue !== undefined)
    .map(([key, entryValue]) => [key, serializeNestedJsonValue(entryValue)] as const);

  return Object.fromEntries(entries) as Prisma.InputJsonObject;
}

export function toPrismaJsonValue(
  value: unknown
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
  const serialized = serializeNestedJsonValue(value);

  if (serialized === null) {
    return Prisma.NullableJsonNullValueInput.JsonNull;
  }

  return serialized;
}
