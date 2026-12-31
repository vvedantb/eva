import { v, type Infer } from "convex/values";
import { parseResultEvent, type ParsedResultEvent } from "@eva/shared/resultEvent";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader } from "../_generated/server";
import { contextWindowForRawModel } from "../_validators/aiModels";
import { meterTokenFields } from "../_validators/tableFields";

export const contextUsageValidator = v.object({
  usedTokens: v.number(),
  maxTokens: v.union(v.number(), v.null()),
  model: v.string(),
  usage: v.object(meterTokenFields),
  costs: v.object({ totalUSD: v.number() }),
});

export function contextReading(event: ParsedResultEvent) {
  return {
    usedTokens: event.contextUsedTokens,
    contextWindow: event.contextWindow,
    model: event.model,
    usage: {
      inputTokens: event.inputTokens,
      outputTokens: event.outputTokens,
      cachedInputReadTokens: event.cacheReadTokens,
      cachedInputWriteTokens: event.cacheCreationTokens,
    },
  };
}

export function contextResult(
  { reading, totalUSD }: Pick<Doc<"projectRunMeters">, "reading" | "totalUSD">,
): Infer<typeof contextUsageValidator> {
  const { contextWindow, ...fields } = reading;
  return {
    ...fields,
    maxTokens: contextWindow > 0 ? contextWindow : contextWindowForRawModel(reading.model),
    costs: { totalUSD },
  };
}

export async function meterFromLogs(db: DatabaseReader, logs: readonly Doc<"logs">[]) {
  const latest = logs.find(log => log.model !== undefined) ?? logs[0];
  if (!latest) return null;
  const row = await db.query("logResultEvents")
    .withIndex("by_log", q => q.eq("logId", latest._id)).unique();
  return {
    latestAt: latest.createdAt,
    knownModel: latest.model !== undefined,
    reading: contextReading(parseResultEvent(row?.rawResultEvent ?? latest.rawResultEvent)),
    totalUSD: logs.reduce((sum, log) => sum + (log.costUsd ?? 0), 0),
  };
}

export async function readContextUsage(db: DatabaseReader, logs: readonly Doc<"logs">[]) {
  const meter = await meterFromLogs(db, logs);
  return meter && contextResult(meter);
}
