import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { folderRepoKey, leastLoaded, parseFolderPath } from "@eva/shared/computers";

const MAX_REMEMBERED_FOLDERS = 30;
const MAX_AWAKE_CHATS = 100;
const CHAT_SETTLES_MS = 30_000;

/** Loads a computer for its owner. For anyone else it does not exist. */
export async function getOwnComputer(
  db: GenericDatabaseReader<DataModel>,
  computerId: Id<"computers">,
  userId: Id<"users">,
): Promise<Doc<"computers">> {
  const computer = await db.get(computerId);
  if (computer?.userId !== userId) throw new Error("Computer not found");
  return computer;
}

export async function computersOf(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
): Promise<Doc<"computers">[]> {
  return await db
    .query("computers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(100);
}

export async function chatsAwakeOn(
  ctx: QueryCtx,
  computerId: Id<"computers">,
): Promise<Doc<"sessions">[]> {
  const perStatus = await Promise.all(
    (["active", "starting"] as const).map((status) =>
      ctx.db
        .query("sessions")
        .withIndex("by_computer_and_status", (q) =>
          q.eq("computerId", computerId).eq("status", status),
        )
        .take(MAX_AWAKE_CHATS),
    ),
  );
  return perStatus.flat();
}

/**
 * How many chats are awake on a computer. `newChats` are those that still start,
 * or did so shortly before the computer's last report: the memory in that report
 * does not hold them yet.
 */
export async function chatCounts(
  ctx: QueryCtx,
  { _id, lastSeenAt = 0 }: Pick<Doc<"computers">, "_id" | "lastSeenAt">,
): Promise<{ awakeChats: number; newChats: number }> {
  const awake = await chatsAwakeOn(ctx, _id);
  const since = lastSeenAt - CHAT_SETTLES_MS;
  const fresh = awake.filter(({ status, createdAt }) => status === "starting" || (createdAt ?? 0) > since);
  return { awakeChats: awake.length, newChats: fresh.length };
}

async function leastLoadedOf(
  ctx: MutationCtx,
  userId: Id<"users">,
): Promise<Id<"computers"> | undefined> {
  const computers = await computersOf(ctx.db, userId);
  const counted = await Promise.all(
    computers.map(async (computer) => ({
      ...computer,
      ...(await chatCounts(ctx, computer)),
    })),
  );
  return leastLoaded(counted, Date.now())?._id;
}

/**
 * Checks that the caller owns the computer of a new chat, and keeps the chat's
 * folder in the computer's list. For "any" it picks the computer, or none when
 * all are full or offline: the chat then runs in the cloud, as the New dialog
 * shows. The folder's path comes back in its stored form.
 */
export async function claimComputer(
  ctx: MutationCtx & { userId: Id<"users"> },
  args: { computerId?: Id<"computers"> | "any"; ownFolder?: string },
  repo: { owner: string; name: string },
): Promise<{ computerId?: Id<"computers">; ownFolder?: string }> {
  if (args.computerId === undefined || args.computerId === "any") {
    if (args.ownFolder !== undefined) throw new Error("Choose the computer that has the folder");
    return args.computerId === undefined ? {} : { computerId: await leastLoadedOf(ctx, ctx.userId) };
  }
  const computer = await getOwnComputer(ctx.db, args.computerId, ctx.userId);
  const { _id: computerId } = computer;
  if (args.ownFolder === undefined) return { computerId };
  const path = parseFolderPath(args.ownFolder);
  if (path === null) throw new Error("Write the full path of the folder");
  const entry = { repo: folderRepoKey(repo), path };
  const others = (computer.folders ?? []).filter(
    (folder) => folder.repo !== entry.repo || folder.path !== path,
  );
  await ctx.db.patch(computerId, {
    folders: [entry, ...others].slice(0, MAX_REMEMBERED_FOLDERS),
  });
  return { computerId, ownFolder: path };
}
