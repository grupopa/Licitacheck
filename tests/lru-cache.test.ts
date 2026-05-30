import { describe, it, expect } from "vitest";
import { createLruCache } from "@/server/lib/lru-cache";

describe("LRU Cache", () => {
  it("stores and retrieves values", () => {
    const cache = createLruCache<string>({ maxEntries: 10, defaultTtlMs: 60_000 });
    cache.set("key1", "value1");
    expect(cache.get("key1")).toBe("value1");
  });

  it("returns null for missing keys", () => {
    const cache = createLruCache<string>({ maxEntries: 10, defaultTtlMs: 60_000 });
    expect(cache.get("missing")).toBeNull();
  });

  it("expires entries after TTL", () => {
    const cache = createLruCache<string>({ maxEntries: 10, defaultTtlMs: 1 });
    cache.set("key1", "value1");

    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(cache.get("key1")).toBeNull();
        resolve();
      }, 10);
    });
  });

  it("evicts oldest entries when max is exceeded", () => {
    const cache = createLruCache<string>({ maxEntries: 3, defaultTtlMs: 60_000 });
    cache.set("a", "1");
    cache.set("b", "2");
    cache.set("c", "3");
    cache.set("d", "4");

    expect(cache.get("a")).toBeNull();
    expect(cache.get("b")).toBe("2");
    expect(cache.get("d")).toBe("4");
  });

  it("moves accessed entries to end (LRU behavior)", () => {
    const cache = createLruCache<string>({ maxEntries: 3, defaultTtlMs: 60_000 });
    cache.set("a", "1");
    cache.set("b", "2");
    cache.set("c", "3");

    cache.get("a");
    cache.set("d", "4");

    expect(cache.get("a")).toBe("1");
    expect(cache.get("b")).toBeNull();
  });

  it("has() returns correct state", () => {
    const cache = createLruCache<string>({ maxEntries: 10, defaultTtlMs: 60_000 });
    cache.set("key1", "value1");
    expect(cache.has("key1")).toBe(true);
    expect(cache.has("missing")).toBe(false);
  });

  it("delete() removes entries", () => {
    const cache = createLruCache<string>({ maxEntries: 10, defaultTtlMs: 60_000 });
    cache.set("key1", "value1");
    cache.delete("key1");
    expect(cache.get("key1")).toBeNull();
  });

  it("clear() removes all entries", () => {
    const cache = createLruCache<string>({ maxEntries: 10, defaultTtlMs: 60_000 });
    cache.set("a", "1");
    cache.set("b", "2");
    cache.clear();
    expect(cache.size()).toBe(0);
  });

  it("respects custom TTL per entry", () => {
    const cache = createLruCache<string>({ maxEntries: 10, defaultTtlMs: 60_000 });
    cache.set("short", "value", 1);
    cache.set("long", "value", 60_000);

    return new Promise<void>((resolve) => {
      setTimeout(() => {
        expect(cache.get("short")).toBeNull();
        expect(cache.get("long")).toBe("value");
        resolve();
      }, 10);
    });
  });
});
