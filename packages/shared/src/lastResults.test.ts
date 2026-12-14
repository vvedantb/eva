import { describe, expect, test } from "bun:test";
import { clearLastResults, lastResultStore } from "./lastResults";

describe("lastResultStore", () => {
  test("returns a fresh value and falls back to it while loading", () => {
    const store = lastResultStore<{ n: number }>();
    const value = { n: 1 };
    expect(store.read("a", value)).toBe(value);
    expect(store.read("a", undefined)).toBe(value);
    expect(store.read("b", undefined)).toBeUndefined();
  });

  test("returns an error without storing it", () => {
    const store = lastResultStore<number>();
    store.read("a", 1);
    const error = new Error("boom");
    expect(store.read("a", error)).toBe(error);
    expect(store.read("a", undefined)).toBe(1);
  });

  test("evicts the oldest key past the limit, counting a re-set key as new", () => {
    const store = lastResultStore<number>();
    for (let i = 0; i < 200; i++) store.read(`k${i}`, i);
    store.read("k0", 0);
    store.read("k200", 200);
    expect(store.read("k0", undefined)).toBe(0);
    expect(store.read("k1", undefined)).toBeUndefined();
    expect(store.read("k200", undefined)).toBe(200);
  });

  test("clearLastResults empties every store", () => {
    const pages = lastResultStore<string>();
    const counts = lastResultStore<number>();
    pages.read("a", "rows");
    counts.read("a", 3);
    clearLastResults();
    expect(pages.read("a", undefined)).toBeUndefined();
    expect(counts.read("a", undefined)).toBeUndefined();
  });
});
