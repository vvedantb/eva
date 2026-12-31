import { invalidateInboxScope } from "./_inboxScope";
import type { GenericDatabaseReader } from "convex/server";
import { v, type Infer } from "convex/values";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import {
  authQuery,
  authMutation,
  getTeamMembership,
  hasRepoAccess,
  requireTeamOwner,
} from "./functions";
import { getUserPresenceRow } from "./_users/lastSeen";
import { accentColorValidator, teamMemberRoleValidator } from "./validators";
import { rejectSandboxCaller } from "./_auth/sandboxIdentity";
import { LIST_LIMIT } from "./_shared/readLimits";

async function assertNotLastOwner(
  db: GenericDatabaseReader<DataModel>,
  membership: Doc<"teamMembers">,
  action: "remove" | "demote",
): Promise<void> {
  if (membership.role !== "owner") return;
  const owners = await db
    .query("teamMembers")
    .withIndex("by_team_and_role", (q) =>
      q.eq("teamId", membership.teamId).eq("role", "owner"),
    )
    .take(2);
  if (owners.length < 2) {
    throw new Error(`Cannot ${action} the last owner from the team`);
  }
}

async function visibleMembers(
  db: GenericDatabaseReader<DataModel>,
  teamId: Id<"teams">,
  userId: Id<"users">,
) {
  if (!(await getTeamMembership(db, teamId, userId))) return [];
  return db.query("teamMembers")
    .withIndex("by_team", q => q.eq("teamId", teamId))
    .take(LIST_LIMIT);
}

/** Live navigation updates must not invalidate every teammate's profile. */
export const activity = authQuery({
  args: { teamId: v.id("teams") },
  returns: v.array(v.object({
    userId: v.id("users"),
    lastSeenAt: v.optional(v.number()),
    lastSeenPath: v.optional(v.string()),
  })),
  handler: async (ctx, { teamId }) => {
    const members = await visibleMembers(ctx.db, teamId, ctx.userId);
    return Promise.all(members.map(async ({ userId }) => {
      const row = await getUserPresenceRow(ctx.db, userId);
      return { userId, lastSeenAt: row?.lastSeenAt, lastSeenPath: row?.lastSeenPath };
    }));
  },
});

/** Profiles include legacy activity fields for members who predate userPresence. */
export const list = authQuery({
  args: { teamId: v.id("teams") },
  returns: v.array(
    v.object({
      _id: v.id("teamMembers"),
      _creationTime: v.number(),
      teamId: v.id("teams"),
      userId: v.id("users"),
      role: teamMemberRoleValidator,
      joinedAt: v.number(),
      user: v.union(
        v.object({
          _id: v.id("users"),
          email: v.optional(v.string()),
          fullName: v.optional(v.string()),
          firstName: v.optional(v.string()),
          lastName: v.optional(v.string()),
          lastSeenAt: v.optional(v.number()),
          lastSeenPath: v.optional(v.string()),
        }),
        v.null(),
      ),
    }),
  ),
  handler: async (ctx, args) => {
    const members = await visibleMembers(ctx.db, args.teamId, ctx.userId);

    return await Promise.all(
      members.map(async (member) => {
        const user = await ctx.db.get(member.userId);
        if (!user) return { ...member, user: null };
        return {
          ...member,
          user: {
            _id: user._id,
            email: user.email,
            fullName: user.fullName,
            firstName: user.firstName,
            lastName: user.lastName,
            lastSeenAt: user.lastSeenAt,
            lastSeenPath: user.lastSeenPath,
          },
        };
      }),
    );
  },
});

export const teammateValidator = v.object({
  _id: v.id("users"),
  fullName: v.optional(v.string()),
  email: v.optional(v.string()),
  accentColor: v.optional(accentColorValidator),
});

export async function listRepoTeammates(
  db: GenericDatabaseReader<DataModel>,
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
): Promise<Infer<typeof teammateValidator>[]> {
  if (!(await hasRepoAccess(db, repoId, userId))) return [];
  const repo = await db.get(repoId);
  const teamId = repo?.teamId;
  if (!teamId) return [];

  const members = await db
    .query("teamMembers")
    .withIndex("by_team", (q) => q.eq("teamId", teamId))
    .take(LIST_LIMIT);

  const callerOnTeam = members.some((m) => m.userId === userId);
  const users = await Promise.all(members.map((member) => db.get(member.userId)));
  return users.flatMap((user) =>
    user
      ? [
          {
            _id: user._id,
            fullName: user.fullName,
            email: callerOnTeam ? user.email : undefined,
            accentColor: user.customTheme?.accentColor,
          },
        ]
      : [],
  );
}

/**
 * Lists the user profiles that can be `@`-mentioned in a repo: the members of
 * the repo's team. Takes a repoId rather than a teamId because mention pickers
 * live on repo-scoped surfaces (chats, comments) that know the repo but not
 * necessarily the team. Returns empty when the caller lacks repo access or the
 * repo has no team (personal repo — nobody else to mention).
 */
export const listForRepo = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(teammateValidator),
  handler: (ctx, args) => listRepoTeammates(ctx.db, args.repoId, ctx.userId),
});

export const add = authMutation({
  args: {
    teamId: v.id("teams"),
    userEmail: v.string(),
  },
  returns: v.id("teamMembers"),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    await requireTeamOwner(
      ctx.db,
      args.teamId,
      ctx.userId,
      "Only team owners can add members",
    );

    const targetUser = await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", args.userEmail))
      .first();

    if (!targetUser) {
      throw new Error("User not found");
    }

    const existingMembership = await getTeamMembership(
      ctx.db,
      args.teamId,
      targetUser._id,
    );

    if (existingMembership) {
      throw new Error("User is already a member of this team");
    }

    const memberId = await ctx.db.insert("teamMembers", {
      teamId: args.teamId,
      userId: targetUser._id,
      role: "member",
      joinedAt: Date.now(),
    });

    await invalidateInboxScope(ctx, targetUser._id);
    return memberId;
  },
});

/** Removes a member from a team. Prevents removing the last owner. Only owners can remove. */
export const remove = authMutation({
  args: {
    teamId: v.id("teams"),
    userId: v.id("users"),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    await requireTeamOwner(
      ctx.db,
      args.teamId,
      ctx.userId,
      "Only team owners can remove members",
    );

    const targetMembership = await getTeamMembership(
      ctx.db,
      args.teamId,
      args.userId,
    );

    if (!targetMembership) {
      throw new Error("User is not a member of this team");
    }

    await assertNotLastOwner(ctx.db, targetMembership, "remove");

    await ctx.db.delete(targetMembership._id);
    await invalidateInboxScope(ctx, targetMembership.userId);
    return null;
  },
});

export const updateRole = authMutation({
  args: {
    teamId: v.id("teams"),
    userId: v.id("users"),
    role: teamMemberRoleValidator,
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    await rejectSandboxCaller(ctx);
    await requireTeamOwner(
      ctx.db,
      args.teamId,
      ctx.userId,
      "Only team owners can change member roles",
    );

    const targetMembership = await getTeamMembership(
      ctx.db,
      args.teamId,
      args.userId,
    );

    if (!targetMembership) {
      throw new Error("User is not a member of this team");
    }

    if (args.role !== "owner") {
      await assertNotLastOwner(ctx.db, targetMembership, "demote");
    }

    await ctx.db.patch(targetMembership._id, { role: args.role });
    return null;
  },
});
