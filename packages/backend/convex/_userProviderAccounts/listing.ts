import type { ProjectAccount } from "../_projects/projectAccount";
import type { QueryCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { resolveUserDisplayFirstName } from "./defaults";
import { listTeammateUserIds } from "./sharing";
import { SMALL_SET_LIMIT } from "../_shared/readLimits";

const MASKED_CREDENTIAL_VALUE = "••••••";

export async function listAccountsFor(
  ctx: QueryCtx,
  userId: Id<"users">,
  isOwn: boolean,
) {
  const [ownName, rows] = await Promise.all([
    resolveUserDisplayFirstName(ctx.db, userId),
    ctx.db
      .query("userProviderAccounts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(SMALL_SET_LIMIT),
  ]);
  const displayName = ownName ?? "Personal";
  const usedByIds = [
    ...new Set(
      rows.flatMap((row) =>
        row.lastUsedByUserId && row.lastUsedByUserId !== userId
          ? [row.lastUsedByUserId]
          : [],
      ),
    ),
  ];
  const usedByNames = await Promise.all(
    usedByIds.map((id) => resolveUserDisplayFirstName(ctx.db, id)),
  );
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
      isOwn,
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
) {
  const [own, teammateRows] = await Promise.all([
    listAccountsFor(ctx, ownerUserId, true),
    listTeammateUserIds(ctx.db, ownerUserId).then((teammates) =>
      Promise.all(
        teammates.map((teammateId) => listAccountsFor(ctx, teammateId, false)),
      ),
    ),
  ]);
  const shared = teammateRows.flat().filter((row) => row.shared);
  return [...own, ...shared];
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
    (await listAccountsFor(ctx, project.userId, false)).find(
      (item) => item._id === accountId,
    );
  if (!row) return rows;
  return [row, ...rows.filter((item) => item._id !== accountId)];
}
