import { v, type Infer } from "convex/values";
import { parseResultEvent } from "@eva/shared/resultEvent";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { contextWindowForRawModel } from "../_validators/aiModels";
import { readResultEvent } from "./resultEvents";

export const contextUsageValidator = v.object({
  usedTokens: v.number(),
  maxTokens: v.union(v.number(), v.null()),
  model: v.string(),
  usage: v.object({
    inputTokens: v.number(),
    outputTokens: v.number(),
    cachedInputReadTokens: v.number(),
    cachedInputWriteTokens: v.number(),
  }),
  costs: v.object({ totalUSD: v.number() }),
});

/**
 * What the context meter shows for some runs, newest first: the window the
 * latest run with a known model left behind, and the cost of all of them.
 * Costs come from the small usage columns, so only one raw event is read.
 */
export async function readContextUsage(
  db: DatabaseReader,
  logs: readonly Doc<"logs">[],
): Promise<Infer<typeof contextUsageValidator> | null> {
  const latest = logs.find((log) => log.model !== undefined) ?? logs[0];
  if (latest === undefined) return null;
  const event = parseResultEvent(await readResultEvent(db, latest));
  return {
    usedTokens: event.contextUsedTokens,
    maxTokens:
      event.contextWindow > 0
        ? event.contextWindow
        : contextWindowForRawModel(event.model),
    model: event.model,
    usage: {
      inputTokens: event.inputTokens,
      outputTokens: event.outputTokens,
      cachedInputReadTokens: event.cacheReadTokens,
      cachedInputWriteTokens: event.cacheCreationTokens,
    },
    costs: {
      totalUSD: logs.reduce((sum, log) => sum + (log.costUsd ?? 0), 0),
    },
  };
}
