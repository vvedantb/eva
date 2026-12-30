import type { Infer } from "convex/values";
import { v } from "convex/values";
import { tryParseResultEvent, type ParsedResultEvent } from "@eva/shared/resultEvent";
import { logUsageFields } from "../_validators/tableFields";

const logUsageValidator = v.object(logUsageFields);
export type LogUsage = Infer<typeof logUsageValidator>;

export function deriveLogUsage(rawResultEvent: string | undefined): LogUsage {
  return logUsageFromEvent(tryParseResultEvent(rawResultEvent));
}

export function logUsageFromEvent(parsed: ParsedResultEvent | null): LogUsage {
  if (!parsed) return {};
  return {
    costUsd: parsed.costUsd,
    model: parsed.model === "-" ? undefined : parsed.model,
    provider: parsed.provider || undefined,
    inputTokens: parsed.inputTokens,
    outputTokens: parsed.outputTokens,
    cacheReadTokens: parsed.cacheReadTokens,
    cacheCreationTokens: parsed.cacheCreationTokens,
    durationMs: parsed.durationMs,
    contextWindow: parsed.contextWindow || undefined,
  };
}
