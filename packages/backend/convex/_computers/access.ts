import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { leastLoaded } from "@eva/shared/computers";
import { rejectSandboxCaller } from "../_auth/sandboxIdentity";
import { computerSandboxRange } from "../_sandbox/sandboxRef";
import { isSessionArchived } from "../_sessions/archive";
import { isEntityDeleted } from "../numId";

const MAX_AWAKE_CHATS = 100;
const MAX_CLOSED_CHATS = 200;
const MAX_CHATS_WITH_FILES = 1000;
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

export async function withLatestReport(
  db: GenericDatabaseReader<DataModel>,
  computer: Doc<"computers">,
): Promise<Doc<"computers">> {
  if (!computer.reportId) return computer;
  const report = await db.get(computer.reportId);
  if (!report) return computer;
  return { ...computer, lastSeenAt: report.lastSeenAt, usage: report.usage };
}

export async function computerWithReport(
  db: GenericDatabaseReader<DataModel>,
  id: Id<"computers">,
) {
  const computer = await db.get(id);
  return computer && withLatestReport(db, computer);
}

export async function linkedComputers(
  db: GenericDatabaseReader<DataModel>,
  userId: Id<"users">,
): Promise<Doc<"computers">[]> {
  return await db
    .query("computers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(100);
}

export async function computersOf(db: GenericDatabaseReader<DataModel>, userId: Id<"users">) {
  const rows = await linkedComputers(db, userId);
  return Promise.all(rows.map(row => withLatestReport(db, row)));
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

/** The newest closed chats of a computer. */
export async function closedChatsOn(
  ctx: QueryCtx,
  computerId: Id<"computers">,
): Promise<Doc<"sessions">[]> {
  return await ctx.db
    .query("sessions")
    .withIndex("by_computer_and_status", (q) =>
      q.eq("computerId", computerId).eq("status", "closed"),
    )
    .order("desc")
    .take(MAX_CLOSED_CHATS);
}

/** The deleted and done chats whose files are still on the computer. */
export async function finishedChatsOn(
  ctx: QueryCtx,
  computerId: Id<"computers">,
): Promise<Doc<"sessions">[]> {
  const { first, end } = computerSandboxRange(computerId);
  const withFiles = await ctx.db
    .query("sessions")
    .withIndex("by_sandbox", (q) => q.gte("sandboxId", first).lt("sandboxId", end))
    .take(MAX_CHATS_WITH_FILES);
  return withFiles
    .filter(
      (session) =>
        session.status === "closed" && (isSessionArchived(session) || isEntityDeleted(session)),
    )
    .sort((a, b) => b._creationTime - a._creationTime);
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
 * Checks that the caller owns the computer of a new chat. For "any" it picks the
 * computer, or none when all are full or offline: the chat then runs in the
 * cloud, as the New dialog shows. A program in a sandbox cannot pick one with the
 * sandbox's own token. For the MCP tools, `resolveMcpComputer` decides.
 */
export async function claimComputer(
  ctx: MutationCtx & { userId: Id<"users"> },
  choice: Id<"computers"> | "any" | undefined,
): Promise<Id<"computers"> | undefined> {
  if (choice === undefined) return undefined;
  await rejectSandboxCaller(ctx);
  if (choice === "any") return await leastLoadedOf(ctx, ctx.userId);
  return (await getOwnComputer(ctx.db, choice, ctx.userId))._id;
}
