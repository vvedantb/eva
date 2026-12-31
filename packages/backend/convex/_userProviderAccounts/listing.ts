import type { ProjectAccount } from "../_projects/projectAccount";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { resolveUserDisplayFirstName } from "./defaults";
import { listTeammateUserIds } from "./sharing";
import { SMALL_SET_LIMIT } from "../_shared/readLimits";

type AccountProvider = Doc<"userProviderAccounts">["provider"];

const MASKED_CREDENTIAL_VALUE = "••••••";

export async function listAccountsFor(
  ctx: QueryCtx,
  userId: Id<"users">,
  scope: "own" | "shared" | "project",
  provider?: AccountProvider,
) {
  const accounts = ctx.db.query("userProviderAccounts");
  const query = scope === "shared"
    ? provider === undefined
      ? accounts.withIndex("by_user_shared", q => q.eq("userId", userId).eq("shared", true))
      : accounts.withIndex("by_user_shared_provider", q =>
          q.eq("userId", userId).eq("shared", true).eq("provider", provider))
    : provider === undefined
      ? accounts.withIndex("by_user", q => q.eq("userId", userId))
      : accounts.withIndex("by_user_and_provider", q => q.eq("userId", userId).eq("provider", provider));
  const rows = await query.take(SMALL_SET_LIMIT);
  if (rows.length === 0) return [];
  const usedByIds = [
    ...new Set(
      rows.flatMap((row) =>
        row.lastUsedByUserId && row.lastUsedByUserId !== userId
          ? [row.lastUsedByUserId]
          : [],
      ),
    ),
  ];
  const [ownName, usedByNames] = await Promise.all([
    resolveUserDisplayFirstName(ctx.db, userId),
    Promise.all(usedByIds.map((id) => resolveUserDisplayFirstName(ctx.db, id))),
  ]);
  const displayName = ownName ?? "Personal";
  const names = new Map<Id<"users">, string | undefined>();
  usedByIds.forEach((id, i) => {
    names.set(id, usedByNames[i]);
  });
  const items = [];
  for (const row of rows) {
    const usedBy = row.lastUsedByUserId;
    items.push({
      _id: row._id,
      _creationTime: row._creationTime,
      provider: row.provider,
      label: displayName,
      credentials: row.credentials.map((entry) => ({
        key: entry.key,
        value: MASKED_CREDENTIAL_VALUE,
      })),
      shared: row.shared === true,
      isOwn: scope === "own",
      lastUsedAt: row.lastUsedAt,
      lastUsedByName:
        usedBy && usedBy !== userId ? names.get(usedBy) : undefined,
      updatedAt: row.updatedAt,
    });
  }
  return items;
}

export async function listSelectableAccountsFor(
  ctx: QueryCtx,
  ownerUserId: Id<"users">,
  provider?: AccountProvider,
) {
  const [own, teammateRows] = await Promise.all([
    listAccountsFor(ctx, ownerUserId, "own", provider),
    listTeammateUserIds(ctx.db, ownerUserId).then((teammates) =>
      Promise.all(
        teammates.map((teammateId) => listAccountsFor(ctx, teammateId, "shared", provider)),
      ),
    ),
  ]);
  return [...own, ...teammateRows.flat()];
}

type AccountListItem = Awaited<ReturnType<typeof listAccountsFor>>[number];

export async function withProjectAccountFirst(
  ctx: QueryCtx,
  rows: AccountListItem[],
  project: ProjectAccount | null,
): Promise<AccountListItem[]> {
  const accountId = project?.providerAccountId;
  if (!project || accountId === undefined) return rows;
  const row =
    rows.find((item) => item._id === accountId) ??
    (await listAccountsFor(ctx, project.userId, "project")).find(
      (item) => item._id === accountId,
    );
  if (!row) return rows;
  return [row, ...rows.filter((item) => item._id !== accountId)];
}
