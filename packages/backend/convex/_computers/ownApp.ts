import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import { invalidateInboxScope } from "../_inboxScope";
import { isPersonCalling } from "../_auth/sandboxIdentity";
import { getOwnComputer } from "./access";

const OWNER_THAT_GITHUB_DOES_NOT_ALLOW = "my_computer";

function addressName({ _id, name }: Pick<Doc<"computers">, "_id" | "name">): string {
  return `${name} ${_id.slice(3, 9)}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

/**
 * Gives a computer that takes commands its own entry in the list of apps. Its chats work
 * on the computer itself, and only its owner sees them: the entry belongs to no team. It
 * is no repo, so it has no GitHub installation. After the computer is removed, the entry
 * stays, so that the person can still read the old chats.
 */
export async function ensureOwnApp(ctx: MutationCtx, computer: Doc<"computers">): Promise<void> {
  if (computer.repoId !== undefined) return;
  const repoId = await ctx.db.insert("githubRepos", {
    owner: OWNER_THAT_GITHUB_DOES_NOT_ALLOW,
    name: addressName(computer),
    label: computer.name,
    installationId: 0,
    connected: false,
    connectedBy: computer.userId,
    computerId: computer._id,
  });
  await ctx.db.insert("repoTaskTags", { repoId, counts: [] });
  await ctx.db.patch(computer._id, { repoId });
  await invalidateInboxScope(ctx, computer.userId);
}

/** Checks a new chat that will work on a computer itself: only its owner in person can start one. */
export async function claimControl(
  ctx: MutationCtx & { userId: Id<"users"> },
  computerId: Id<"computers">,
): Promise<Id<"computers">> {
  if (!(await isPersonCalling(ctx))) {
    throw new Error("Only you can start a chat that works on your computer itself. Start it in Eva.");
  }
  const computer = await getOwnComputer(ctx.db, computerId, ctx.userId);
  if (computer.system?.controllable !== true) {
    throw new Error(`Eva cannot run commands on ${computer.name} itself.`);
  }
  return computerId;
}
