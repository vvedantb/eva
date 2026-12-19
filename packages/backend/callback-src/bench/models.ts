import { z } from "zod";

export const benchModelSchema = z.enum(["opus", "sonnet"]);
export type BenchModel = z.infer<typeof benchModelSchema>;

export const BENCH_MODELS = {
  opus: {
    cli: "claude:opus",
    id: "claude-opus-5-5",
    usdPerToken: { input: 4e-6, output: 20e-6, cacheRead: 0.2e-6, cacheWrite1h: 8e-6 },
  },
  sonnet: {
    cli: "claude:sonnet",
    id: "claude-sonnet-5-5",
    usdPerToken: { input: 2e-6, output: 10e-6, cacheRead: 0.1e-6, cacheWrite1h: 4e-6 },
  },
} as const satisfies Record<
  BenchModel,
  {
    cli: string;
    id: string;
    usdPerToken: { input: number; output: number; cacheRead: number; cacheWrite1h: number };
  }
>;

export type StreamedUsage = {
  input_tokens: number;
  cache_read_input_tokens?: number | null;
  cache_creation_input_tokens?: number | null;
};

export function estimateCostFromStreamedUsage(
  model: BenchModel,
  starts: readonly StreamedUsage[],
  outputTokens: number,
): number {
  const price = BENCH_MODELS[model].usdPerToken;
  let cost = outputTokens * price.output;
  for (const usage of starts) {
    cost +=
      usage.input_tokens * price.input +
      (usage.cache_read_input_tokens ?? 0) * price.cacheRead +
      (usage.cache_creation_input_tokens ?? 0) * price.cacheWrite1h;
  }
  return cost;
}
