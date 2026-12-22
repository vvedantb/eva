export { parseResultEvent, getTotalInputTokens } from "./resultEvent";

const usdWhole = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const usdSubCent = new Intl.NumberFormat("en-GB", {
  style: "currency",
  currency: "USD",
  currencyDisplay: "narrowSymbol",
  minimumFractionDigits: 3,
  maximumFractionDigits: 4,
});

export function formatCost(costUsd: number): string {
  if (!Number.isFinite(costUsd)) return usdWhole.format(0);
  const abs = Math.abs(costUsd);
  if (abs > 0 && abs < 0.01) return usdSubCent.format(costUsd);
  return usdWhole.format(costUsd);
}

/** Spend divided by PRs merged in the same range and apps, or "—" when none merged. */
export function formatCostPerMergedPr(costUsd: number, prsMerged: number): string {
  return prsMerged > 0 ? formatCost(costUsd / prsMerged) : "—";
}

export function formatTokens(count: number): string {
  if (count === 0) return "0";
  if (count >= 1e12) return `${(count / 1e12).toFixed(1)}T`;
  if (count >= 1e9) return `${(count / 1e9).toFixed(1)}B`;
  if (count >= 1e6) return `${(count / 1e6).toFixed(1)}M`;
  if (count >= 1e3) return `${(count / 1e3).toFixed(1)}k`;
  return String(count);
}

export function sharePercent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** Share of all input tokens (uncached, cache reads, cache writes) served from the cache, in percent; null with no input. */
export function cacheHitPercent(tokens: {
  inputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}): number | null {
  const total =
    tokens.inputTokens + tokens.cacheReadTokens + tokens.cacheCreationTokens;
  return total > 0 ? (tokens.cacheReadTokens / total) * 100 : null;
}

export function usageOverviewNotes(totals: { completions: number; unpricedCompletions: number }): string[] {
  const notes: string[] = [];
  if (totals.unpricedCompletions > 0) {
    notes.push(
      `${totals.unpricedCompletions} of ${totals.completions} completions have no published rate and add nothing to cache savings.`,
    );
  }
  return notes;
}
