import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Id } from "../_generated/dataModel";
import { defaultAccountForProvider } from "@eva/shared";
import { getAIModelProvider } from "../validators";
import { isAccountUsableBy } from "./sharing";
import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";

export async function resolveDefaultProviderAccountId(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
  model: string | undefined,
): Promise<Id<"userProviderAccounts"> | undefined> {
  const accounts = await readAllPages((cursor) =>
    pagedReader(db)
      .query("userProviderAccounts")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  const own = [...accounts]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .map((account) => ({ id: account._id, provider: account.provider, isOwn: true }));
  return defaultAccountForProvider(own, getAIModelProvider(model)) ?? undefined;
}

export async function assertProviderAccountUsableBy(
  db: GenericDatabaseReader<DataModel>,
  providerAccountId: Id<"userProviderAccounts"> | null | undefined,
  ownerUserId: Id<"users">,
): Promise<Id<"userProviderAccounts"> | undefined> {
  if (providerAccountId === null || providerAccountId === undefined) {
    return undefined;
  }
  const account = await db.get(providerAccountId);
  if (!account || !(await isAccountUsableBy(db, account, ownerUserId))) {
    throw new Error("Provider account not found");
  }
  return providerAccountId;
}

type TurnProviderAccountBase = {
  requestedAccountId: Id<"userProviderAccounts"> | undefined;
  ownerUserId: Id<"users">;
  model: string | undefined;
};

async function reconcileUsableAccountForModel(
  db: GenericDatabaseReader<DataModel>,
  ownerUserId: Id<"users">,
  model: string | undefined,
  accountId: Id<"userProviderAccounts"> | undefined,
): Promise<Id<"userProviderAccounts"> | undefined> {
  if (accountId === undefined) return undefined;
  return await reconcileProviderAccountForModel(
    db,
    ownerUserId,
    model,
    accountId,
  );
}

export async function resolveTurnProviderAccountId(
  db: GenericDatabaseReader<DataModel>,
  args:
    | (TurnProviderAccountBase & {
        changePolicy: "owner-only";
        currentAccountId: Id<"userProviderAccounts"> | undefined;
        senderUserId: Id<"users">;
        ownerNoun: "project owner" | "task owner";
      })
    | (TurnProviderAccountBase & {
        changePolicy: "owner-pool";
      }),
): Promise<Id<"userProviderAccounts"> | undefined> {
  if (args.changePolicy === "owner-only") {
    const requested = args.requestedAccountId;
    if (requested === undefined) {
      return await reconcileUsableAccountForModel(
        db,
        args.ownerUserId,
        args.model,
        args.currentAccountId,
      );
    }
    if (
      args.senderUserId !== args.ownerUserId &&
      requested !== args.currentAccountId
    ) {
      throw new Error(
        `Only the ${args.ownerNoun} can change the provider account`,
      );
    }
    const accountId = await assertProviderAccountUsableBy(
      db,
      requested,
      args.ownerUserId,
    );
    return await reconcileUsableAccountForModel(
      db,
      args.ownerUserId,
      args.model,
      accountId,
    );
  }

  const accountId = await assertProviderAccountUsableBy(
    db,
    args.requestedAccountId,
    args.ownerUserId,
  );
  return await reconcileUsableAccountForModel(
    db,
    args.ownerUserId,
    args.model,
    accountId,
  );
}

export async function reconcileProviderAccountForModel(
  db: GenericDatabaseReader<DataModel>,
  ownerUserId: Id<"users">,
  model: string | undefined,
  currentAccountId: Id<"userProviderAccounts"> | undefined,
): Promise<Id<"userProviderAccounts"> | undefined> {
  if (currentAccountId) {
    const account = await db.get(currentAccountId);
    if (
      account &&
      account.provider === getAIModelProvider(model) &&
      (await isAccountUsableBy(db, account, ownerUserId))
    ) {
      return currentAccountId;
    }
  }
  return await resolveDefaultProviderAccountId(db, ownerUserId, model);
}

export async function resolveUserDisplayFirstName(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
): Promise<string | undefined> {
  const user = await db.get(userId);
  if (!user) return undefined;
  const first = user.firstName?.trim();
  if (first) return first;
  const full = user.fullName?.trim();
  return full && full.length > 0 ? full : undefined;
}
