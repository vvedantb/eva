import { describe, expect, test } from "bun:test";
import {
  CLAUDE_PRICING_PER_MILLION,
  computeCacheSavingsUsd,
  normaliseModelId,
  resolveModelPricing,
} from "@eva/shared/modelPricing";

describe("resolveModelPricing", () => {
  test("resolves undated ids directly", () => {
    expect(resolveModelPricing("claude-opus-4-6")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-opus-4-6"],
    );
  });

  test("resolves dated snapshots to their undated row", () => {
    expect(resolveModelPricing("claude-opus-4-5-20251101")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-opus-4-5"],
    );
    expect(resolveModelPricing("claude-haiku-4-5-20251001")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-haiku-4-5"],
    );
  });

  test("prices each minor version on its own row", () => {
    expect(resolveModelPricing("claude-fable-5-1")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-fable-5-1"],
    );
    expect(resolveModelPricing("claude-fable-5-1-20260801")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-fable-5-1"],
    );
    expect(resolveModelPricing("claude-fable-5-2")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-fable-5-2"],
    );
    expect(resolveModelPricing("claude-fable-5-2")?.inputPerMillion).toBe(8);
    expect(resolveModelPricing("claude-fable-5")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-fable-5"],
    );
    expect(resolveModelPricing("claude-opus-5-5")?.inputPerMillion).toBe(4);
    expect(resolveModelPricing("claude-sonnet-5-5")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-sonnet-5-5"],
    );
    expect(resolveModelPricing("claude-opus-5-6")).toMatchObject({
      inputPerMillion: 4,
      cacheReadPerMillion: 0.2,
      outputPerMillion: 20,
    });
    expect(resolveModelPricing("claude-haiku-5-5")).toMatchObject({
      inputPerMillion: 0.1,
      cacheReadPerMillion: 0.01,
      outputPerMillion: 0.5,
    });
    expect(resolveModelPricing("claude-sonnet-5-6")).toMatchObject({
      inputPerMillion: 2,
      cacheReadPerMillion: 0.1,
      outputPerMillion: 10,
    });
  });

  test("an unlisted version does not borrow another version's price", () => {
    expect(resolveModelPricing("claude-opus-5-99")).toBeNull();
    expect(resolveModelPricing("claude-opus-4-50")).toBeNull();
  });

  test("strips provider prefixes and the [1m] context suffix", () => {
    expect(normaliseModelId("claude:claude-sonnet-4-6[1m]")).toBe(
      "claude-sonnet-4-6",
    );
    expect(normaliseModelId("anthropic/claude-opus-4-6")).toBe(
      "claude-opus-4-6",
    );
    expect(resolveModelPricing("claude:claude-sonnet-4-6[1m]")).toBe(
      CLAUDE_PRICING_PER_MILLION["claude-sonnet-4-6"],
    );
  });

  test("returns null for aliases and unknown models rather than guessing", () => {
    expect(resolveModelPricing("sonnet")).toBeNull();
    expect(resolveModelPricing("gpt-5.5")).toBeNull();
    expect(resolveModelPricing("-")).toBeNull();
    expect(resolveModelPricing("")).toBeNull();
  });

  test("every row cites a source URL and an as-of date", () => {
    for (const [model, row] of Object.entries(CLAUDE_PRICING_PER_MILLION)) {
      expect(row.source, model).toMatch(/^https:\/\//);
      expect(row.asOf, model).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(row.cacheReadPerMillion, model).toBeLessThan(row.inputPerMillion);
    }
  });
});

describe("computeCacheSavingsUsd", () => {
  test("is tokens times the input minus cache-read spread", () => {
    expect(computeCacheSavingsUsd("claude-opus-4-6", 1_000_000)).toBeCloseTo(
      4.5,
    );
    expect(computeCacheSavingsUsd("claude-haiku-4-5", 200_000)).toBeCloseTo(
      0.18,
    );
  });

  test("is zero for no cache reads and null for unpriced models", () => {
    expect(computeCacheSavingsUsd("claude-opus-4-6", 0)).toBe(0);
    expect(computeCacheSavingsUsd("claude-opus-4-6", -5)).toBe(0);
    expect(computeCacheSavingsUsd("gpt-5.5", 1_000_000)).toBeNull();
  });
});
