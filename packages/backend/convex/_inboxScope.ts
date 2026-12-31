import type { Doc, Id } from "./_generated/dataModel";
import type { DatabaseReader, DatabaseWriter, MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { gatherAppsAndComputers } from "./_githubRepos/helpers";
import { compactInboxEmail, inboxEmails } from "./_automations/inbox";
import { pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";

type ScopeWriter = Pick<MutationCtx, "db" | "scheduler">;

export function inboxScopeFor(db: DatabaseReader, userId: Id<"users">) {
  return db.query("inboxScopes").withIndex("by_user", q => q.eq("userId", userId)).unique();
}

/**
 * Rebuild from current permissions in a separate transaction. A missing scope always
 * takes the live authorization path, including while this job is queued or retrying.
 */
export async function buildInboxScope(db: DatabaseWriter, userId: Id<"users">) {
  const [user, existing] = await Promise.all([db.get(userId), inboxScopeFor(db, userId)]);
  if (!user?.clerkId) return;
  if (existing) {
    const emails = existing.emails.map(compactInboxEmail);
    if (emails.some((email, i) => email !== existing.emails[i])) {
      await db.patch(existing._id, { emails });
    }
    return;
  }
  const repos = await gatherAppsAndComputers(db, userId, false);
  const emails = await Promise.all(repos.map(repo => inboxEmails(db, repo, userId)));
  await db.insert("inboxScopes", {
    userId,
    clerkId: user.clerkId,
    repoIds: repos.map(repo => repo._id),
    emails: emails.flat(),
  });
}

/** Revoke synchronously with any change to the user's Clerk binding or repo access. */
export async function invalidateInboxScope(ctx: ScopeWriter, userId: Id<"users">) {
  const scope = await inboxScopeFor(ctx.db, userId);
  if (!scope) return;
  await ctx.db.delete(scope._id);
  await ctx.scheduler.runAfter(0, internal.migrations.refreshInboxScope, { userId });
}

export async function invalidateRepoInboxes(
  ctx: ScopeWriter,
  repo: Pick<Doc<"githubRepos">, "connectedBy" | "teamId">,
  nextTeamId?: Id<"teams">,
) {
  const teams = new Set([repo.teamId, nextTeamId].filter(id => id !== undefined));
  const members = await Promise.all([...teams].map(teamId =>
    readAllPages(cursor => pagedReader(ctx.db).query("teamMembers")
      .withIndex("by_team", q => q.eq("teamId", teamId))
      .paginate({ cursor, numItems: READ_PAGE_SIZE }))));
  const viewers = new Set(members.flat().map(member => member.userId));
  if (repo.connectedBy) viewers.add(repo.connectedBy);
  await Promise.all([...viewers].map(userId => invalidateInboxScope(ctx, userId)));
}

export async function updateInboxEmails(
  db: DatabaseWriter,
  userId: Id<"users">,
  repoId: Id<"githubRepos">,
) {
  const scope = await inboxScopeFor(db, userId);
  if (!scope?.repoIds.includes(repoId)) return;
  const repo = await db.get(repoId);
  const current = repo ? await inboxEmails(db, repo, userId) : [];
  const others = scope.emails.filter(email => email.repoId !== repoId);
  await db.patch(scope._id, { emails: [...others, ...current] });
}
