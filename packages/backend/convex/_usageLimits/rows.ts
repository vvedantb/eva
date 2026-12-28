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

export function usageReading(row: Doc<"agentUsageLimits"> | null): PresentedUsageReading | null {
  if (!row) return null;
  const { provider, capturedAt, subscriptionType, status, windows, completeness } = row;
  return { provider, capturedAt, subscriptionType, status, windows, completeness };
}
