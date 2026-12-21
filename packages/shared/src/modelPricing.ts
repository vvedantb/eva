export interface ModelPricing {
  inputPerMillion: number;
  cacheReadPerMillion: number;
  cacheWritePerMillion?: number;
  outputPerMillion: number;
  source: string;
  asOf: string;
}

const ANTHROPIC_PRICING_URL =
  "https://platform.claude.com/docs/en/about-claude/pricing";
const ANTHROPIC_PRICING_AS_OF = "2026-12-21";

function anthropicRow(
  inputPerMillion: number,
  cacheReadPerMillion: number,
  cacheWritePerMillion: number,
  outputPerMillion: number,
): ModelPricing {
  return {
    inputPerMillion,
    cacheReadPerMillion,
    cacheWritePerMillion,
    outputPerMillion,
    source: ANTHROPIC_PRICING_URL,
    asOf: ANTHROPIC_PRICING_AS_OF,
  };
}

export const CLAUDE_PRICING_PER_MILLION: Record<string, ModelPricing> = {
  "claude-fable-5-2": anthropicRow(8, 0.2, 10, 40),
  "claude-mythos-5-2": anthropicRow(8, 0.2, 10, 40),
  "claude-fable-5-1": anthropicRow(10, 0.25, 12.5, 50),
  "claude-mythos-5-1": anthropicRow(10, 0.25, 12.5, 50),
  "claude-fable-5": anthropicRow(10, 1, 12.5, 50),
  "claude-mythos-5": anthropicRow(10, 1, 12.5, 50),
  "claude-opus-5-6": anthropicRow(4, 0.2, 5, 20),
  "claude-opus-5-5": anthropicRow(4, 0.2, 5, 20),
  "claude-opus-5": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-8": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-7": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-6": anthropicRow(5, 0.5, 6.25, 25),
  "claude-opus-4-5": anthropicRow(5, 0.5, 6.25, 25),
  "claude-sonnet-5-6": anthropicRow(2, 0.1, 2.5, 10),
  "claude-sonnet-5-5": anthropicRow(2, 0.1, 2.5, 10),
  "claude-sonnet-5": anthropicRow(2, 0.2, 2.5, 10),
  "claude-sonnet-4-6": anthropicRow(3, 0.3, 3.75, 15),
  "claude-sonnet-4-5": anthropicRow(3, 0.3, 3.75, 15),
  // Rate for prompts up to 100K tokens; longer prompts cost 5x.
  "claude-haiku-5-5": anthropicRow(0.1, 0.01, 0.125, 0.5),
  "claude-haiku-4-5": anthropicRow(1, 0.1, 1.25, 5),
};

export const CODEX_PRICING_PER_MILLION: Record<
  string,
  { input: number; cached: number; output: number }
> = {
  // 2026-09-11; verify against https://developers.openai.com/api/docs/pricing.
  "gpt-6-astra": { input: 10.0, cached: 1.0, output: 50.0 },
  "gpt-5.6-sol": { input: 5.0, cached: 0.5, output: 30.0 },
  "gpt-5.6-terra": { input: 2.0, cached: 0.2, output: 12.0 },
  "gpt-5.6-luna": { input: 0.2, cached: 0.02, output: 1.2 },
  "gpt-5.5": { input: 5.0, cached: 0.5, output: 30.0 },
  "gpt-5.5-pro": { input: 30.0, cached: 30.0, output: 180.0 },

  "gpt-5.4": { input: 1.25, cached: 0.125, output: 10.0 },
  "gpt-5.4-mini": { input: 0.25, cached: 0.025, output: 2.0 },
  "gpt-5.3-codex": { input: 1.25, cached: 0.125, output: 10.0 },
  "gpt-5.2-codex": { input: 1.25, cached: 0.125, output: 10.0 },
  "gpt-5-codex": { input: 1.25, cached: 0.125, output: 10.0 },
};

const PROVIDER_PREFIXES = ["claude:", "anthropic/", "anthropic."];

export function normaliseModelId(model: string): string {
  let id = model.trim().toLowerCase();
  for (const prefix of PROVIDER_PREFIXES) {
    if (id.startsWith(prefix)) {
      id = id.slice(prefix.length);
      break;
    }
  }
  return id.replace(/\[1m\]$/, "");
}

export function resolveModelPricing(model: string): ModelPricing | null {
  const undatedId = normaliseModelId(model).replace(/-\d{8}$/, "");
  return CLAUDE_PRICING_PER_MILLION[undatedId] ?? null;
}

export function computeCacheSavingsUsd(
  model: string,
  cacheReadTokens: number,
): number | null {
  const pricing = resolveModelPricing(model);
  if (!pricing) return null;
  if (!Number.isFinite(cacheReadTokens) || cacheReadTokens <= 0) return 0;
  return (
    (cacheReadTokens *
      (pricing.inputPerMillion - pricing.cacheReadPerMillion)) /
    1_000_000
  );
}
