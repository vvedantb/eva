import { expect, test } from "bun:test";
import fc from "fast-check";
import {
  getTotalInputTokens,
  parseResultEvent,
} from "@eva/shared/resultEvent";

test("58e865b30: pure input, cache reads and cache writes stay in separate buckets and sum to total input", () => {
  fc.assert(
    fc.property(
      fc.nat({ max: 10_000_000 }),
      fc.nat({ max: 10_000_000 }),
      fc.nat({ max: 10_000_000 }),
      fc.nat({ max: 10_000_000 }),
      fc.double({ min: 0, max: 1000, noNaN: true }),
      (input, output, cacheRead, cacheCreation, cost) => {
        const raw = JSON.stringify({
          type: "result",
          total_cost_usd: cost,
          usage: {
            input_tokens: input,
            output_tokens: output,
            cache_read_input_tokens: cacheRead,
            cache_creation_input_tokens: cacheCreation,
          },
          modelUsage: { "claude-x": { costUSD: cost } },
        });
        const parsed = parseResultEvent(raw);
        expect(parsed.inputTokens).toBe(input);
        expect(parsed.outputTokens).toBe(output);
        expect(parsed.cacheReadTokens).toBe(cacheRead);
        expect(parsed.cacheCreationTokens).toBe(cacheCreation);
        expect(parsed.costUsd).toBe(cost);
        expect(getTotalInputTokens(parsed)).toBe(
          input + cacheRead + cacheCreation,
        );
      },
    ),
  );
});
