import type { GenericDatabaseReader } from "convex/server";
import type { Infer } from "convex/values";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { usageLimitProviderValidator } from "../validators";

export type UsageLimitProvider = Infer<typeof usageLimitProviderValidator>;

export type UsageLimitRowKey =
  | {
      provider: UsageLimitProvider;
      providerAccountId: Id<"userProviderAccounts">;
      teamId?: never;
    }
  | {
      provider: UsageLimitProvider;
      teamId: Id<"teams">;
      providerAccountId?: never;
    };

export function parseUsageLimitRowKey(input: {
  provider: UsageLimitProvider;
  providerAccountId?: Id<"userProviderAccounts">;
  teamId?: Id<"teams">;
}): UsageLimitRowKey {
  if (input.providerAccountId !== undefined && input.teamId === undefined) {
    return {
      provider: input.provider,
      providerAccountId: input.providerAccountId,
    };
  }
  if (input.teamId !== undefined && input.providerAccountId === undefined) {
    return { provider: input.provider, teamId: input.teamId };
  }
  throw new Error(
    "A usage limit row is keyed by exactly one of providerAccountId or teamId",
  );
}

export function usageLimitRowIdentity(
  key: UsageLimitRowKey,
):
  | { providerAccountId: Id<"userProviderAccounts"> }
  | { teamId: Id<"teams"> } {
  return key.providerAccountId === undefined
    ? { teamId: key.teamId }
    : { providerAccountId: key.providerAccountId };
}

export const USAGE_LIMIT_READING_MAX_AGE_MS = 24 * 60 * 60 * 1000;

export function isUsageLimitReadingFresh(
  capturedAt: number,
  now: number,
): boolean {
  return now - capturedAt <= USAGE_LIMIT_READING_MAX_AGE_MS;
}

export async function findUsageLimitRow(
  db: GenericDatabaseReader<DataModel>,
  key: UsageLimitRowKey,
): Promise<Doc<"agentUsageLimits"> | null> {
  if (key.providerAccountId === undefined) {
    return await db
      .query("agentUsageLimits")
      .withIndex("by_provider_team", (q) =>
        q.eq("provider", key.provider).eq("teamId", key.teamId),
      )
      .first();
  }
  return await db
    .query("agentUsageLimits")
    .withIndex("by_provider_account", (q) =>
      q
        .eq("provider", key.provider)
        .eq("providerAccountId", key.providerAccountId),
    )
    .first();
}

export type PresentedUsageReading = Pick<
  Doc<"agentUsageLimits">,
  | "provider"
  | "capturedAt"
  | "subscriptionType"
  | "status"
  | "windows"
  | "completeness"
>;

export function presentReading(
  row: PresentedUsageReading | null,
  now: number,
): PresentedUsageReading | null {
  if (row === null) return null;
  if (!isUsageLimitReadingFresh(row.capturedAt, now)) return null;
  const next: PresentedUsageReading = {
    provider: row.provider,
    capturedAt: row.capturedAt,
    ...(row.subscriptionType === undefined
      ? {}
      : { subscriptionType: row.subscriptionType }),
    ...(row.status === undefined ? {} : { status: row.status }),
    ...(row.windows === undefined ? {} : { windows: row.windows }),
    ...(row.completeness === undefined
      ? {}
      : { completeness: row.completeness }),
  };
  const reportedWindows = next.windows;
  if (reportedWindows) {
    const activeWindows = reportedWindows.filter(
      (window) => window.resetsAt === undefined || window.resetsAt > now,
    );
    if (activeWindows.length > 0) {
      next.windows = activeWindows;
    } else {
      delete next.windows;
      if (reportedWindows.length > 0) {
        delete next.status;
        delete next.completeness;
      }
    }
  }
  return next;
}
