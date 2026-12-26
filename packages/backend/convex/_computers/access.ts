import type { GenericDatabaseReader } from "convex/server";
import type { DataModel, Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { folderRepoKey, parseFolderPath } from "@eva/shared/computers";

const MAX_REMEMBERED_FOLDERS = 30;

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

/**
 * Checks that the caller owns the computer of a new chat, and keeps the chat's
 * folder in the computer's list. Returns the folder's path in its stored form.
 */
export async function claimComputer(
  ctx: MutationCtx & { userId: Id<"users"> },
  args: { computerId?: Id<"computers">; ownFolder?: string },
  repo: { owner: string; name: string },
): Promise<string | undefined> {
  if (args.computerId === undefined) {
    if (args.ownFolder === undefined) return undefined;
    throw new Error("Choose the computer that has the folder");
  }
  const computer = await getOwnComputer(ctx.db, args.computerId, ctx.userId);
  if (args.ownFolder === undefined) return undefined;
  const path = parseFolderPath(args.ownFolder);
  if (path === null) throw new Error("Write the full path of the folder");
  const entry = { repo: folderRepoKey(repo), path };
  const others = (computer.folders ?? []).filter(
    (folder) => folder.repo !== entry.repo || folder.path !== path,
  );
  await ctx.db.patch(computer._id, {
    folders: [entry, ...others].slice(0, MAX_REMEMBERED_FOLDERS),
  });
  return path;
}
