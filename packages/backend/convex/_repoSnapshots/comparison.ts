import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import { computeStartupFingerprint } from "../_evaConfig/config";
import { differencesFromCloud, type PreparedContents } from "./contents";

const COMPARABLE_FOR_MS = 14 * 24 * 60 * 60_000;
const MAX_COMPUTERS = 100;

async function contentsOf(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  computerId: Id<"computers"> | undefined,
): Promise<Doc<"preparedContents"> | null> {
  return await db
    .query("preparedContents")
    .withIndex("by_repo_and_computer", (q) => q.eq("repoId", repoId).eq("computerId", computerId))
    .unique();
}

/** For a copy or a computer that is gone. */
export async function forgetPreparedContents(
  ctx: MutationCtx,
  repoId: Id<"githubRepos">,
  computerId: Id<"computers">,
): Promise<void> {
  const row = await contentsOf(ctx.db, repoId, computerId);
  if (row) await ctx.db.delete(row._id);
}

/**
 * Keeps what a preparation of an app brought, in the cloud (no `computerId`) or on a
 * computer, and compares the copies on computers with the cloud's again.
 */
export async function recordPreparedContents(
  ctx: MutationCtx,
  { contents, commands, ...place }: {
    repoId: Id<"githubRepos">;
    computerId?: Id<"computers">;
    commands: string;
    contents: PreparedContents | null;
  },
): Promise<void> {
  const previous = await contentsOf(ctx.db, place.repoId, place.computerId);
  if (previous) await ctx.db.delete(previous._id);
  if (contents) {
    const repo = await ctx.db.get(place.repoId);
    await ctx.db.insert("preparedContents", {
      ...place,
      ...contents,
      commands: `${commands}:${computeStartupFingerprint(repo?.startupCommands ?? [])}`,
      recordedAt: Date.now(),
    });
  }
  const cloud = await contentsOf(ctx.db, place.repoId, undefined);
  const copies = await ctx.db
    .query("computerSnapshots")
    .withIndex("by_repo", (q) => q.eq("repoId", place.repoId))
    .take(MAX_COMPUTERS);
  for (const { _id, ready, computerId } of copies) {
    if (!ready) continue;
    const here = await contentsOf(ctx.db, place.repoId, computerId);
    const differences = cloud && here && areComparable(cloud, here)
      ? differencesFromCloud(cloud, here).join(", ")
      : "";
    if ((ready.differences ?? "") === differences) continue;
    await ctx.db.patch(_id, { ready: { ...ready, differences: differences || undefined } });
  }
}

function areComparable(a: Doc<"preparedContents">, b: Doc<"preparedContents">): boolean {
  return a.commands === b.commands && Math.abs(a.recordedAt - b.recordedAt) <= COMPARABLE_FOR_MS;
}
