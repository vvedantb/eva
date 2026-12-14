import { v } from "convex/values";
import { internalQuery } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { authMutation, authQuery, hasTeamAccess } from "./functions";
import { roleUserValidator, type RoleUser } from "./validators";
import {
  LIST_LIMIT,
  READ_PAGE_SIZE,
  SMALL_SET_LIMIT,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";

const profileReturn = v.object({
  role: v.union(roleUserValidator, v.null()),
  headline: v.string(),
  owns: v.string(),
  askMeAbout: v.string(),
});

const directoryMember = v.object({
  userId: v.id("users"),
  name: v.string(),
  role: v.union(roleUserValidator, v.null()),
  headline: v.string(),
  owns: v.string(),
  askMeAbout: v.string(),
});

function displayName(user: {
  fullName?: string;
  firstName?: string;
  email?: string;
}): string {
  return user.fullName || user.firstName || user.email || "Teammate";
}

/**
 * Is there anyone on this team other than `exceptUserId`?
 *
 * Routing asks this instead of reading `team.isPersonal`, because a team can be
 * flagged personal and still have several members — that is the shape of the
 * main working team in production — so the flag does not answer "is there
 * anyone to ask". Two rows are enough: if either is not the excluded user,
 * somebody else is on the team.
 */
export async function teamHasOtherMembers(
  ctx: QueryCtx,
  teamId: Id<"teams">,
  exceptUserId: Id<"users">,
): Promise<boolean> {
  const members = await ctx.db
    .query("teamMembers")
    .withIndex("by_team", (q) => q.eq("teamId", teamId))
    .take(2);
  return members.some((member) => member.userId !== exceptUserId);
}

async function firstMembershipTeamId(
  ctx: QueryCtx,
  userId: Id<"users">,
): Promise<Id<"teams"> | null> {
  const memberships = await ctx.db
    .query("teamMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(SMALL_SET_LIMIT);
  if (memberships.length === 0) return null;
  for (const row of memberships) {
    if (await teamHasOtherMembers(ctx, row.teamId, userId)) return row.teamId;
  }
  return memberships[0].teamId;
}

/** Current user's role plus work-profile text (from their first real team). */
export const getMine = authQuery({
  args: {},
  returns: profileReturn,
  handler: async (ctx) => {
    const user = await ctx.db.get(ctx.userId);
    const teamId = await firstMembershipTeamId(ctx, ctx.userId);
    const profile = teamId
      ? await ctx.db
          .query("workProfiles")
          .withIndex("by_team_and_user", (q) =>
            q.eq("teamId", teamId).eq("userId", ctx.userId),
          )
          .first()
      : null;
    return {
      role: profile?.role ?? user?.role ?? null,
      headline: profile?.headline ?? "",
      owns: profile?.owns ?? "",
      askMeAbout: profile?.askMeAbout ?? "",
    };
  },
});

/**
 * Writes the caller's work profile to every team they belong to, and mirrors
 * `role` onto `users` so the existing personalisation picker stays in sync.
 */
export const upsertMine = authMutation({
  args: {
    role: v.optional(v.union(roleUserValidator, v.null())),
    headline: v.string(),
    owns: v.string(),
    askMeAbout: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const headline = args.headline.trim();
    const owns = args.owns.trim();
    const askMeAbout = args.askMeAbout.trim();
    if (args.role !== undefined) {
      await ctx.db.patch(ctx.userId, { role: args.role ?? undefined });
    }
    const memberships = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("teamMembers")
        .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const now = Date.now();
    const role =
      args.role === undefined
        ? (await ctx.db.get(ctx.userId))?.role
        : (args.role ?? undefined);
    for (const membership of memberships) {
      const existing = await ctx.db
        .query("workProfiles")
        .withIndex("by_team_and_user", (q) =>
          q.eq("teamId", membership.teamId).eq("userId", ctx.userId),
        )
        .first();
      if (existing) {
        await ctx.db.patch(existing._id, {
          role,
          headline,
          owns,
          askMeAbout,
          updatedAt: now,
        });
      } else {
        await ctx.db.insert("workProfiles", {
          teamId: membership.teamId,
          userId: ctx.userId,
          role,
          headline,
          owns,
          askMeAbout,
          updatedAt: now,
        });
      }
    }
    return null;
  },
});

/** Teammates on a team the caller belongs to — routing directory for the UI. */
export const listForTeam = authQuery({
  args: { teamId: v.id("teams") },
  returns: v.array(directoryMember),
  handler: async (ctx, args) => {
    if (!(await hasTeamAccess(ctx.db, args.teamId, ctx.userId))) {
      throw new Error("Not authorized");
    }
    return listDirectoryForTeam(ctx, args.teamId);
  },
});

export async function listDirectoryForTeam(
  ctx: QueryCtx,
  teamId: Id<"teams">,
): Promise<
  Array<{
    userId: Id<"users">;
    name: string;
    role: RoleUser | null;
    headline: string;
    owns: string;
    askMeAbout: string;
  }>
> {
  const members = await ctx.db
    .query("teamMembers")
    .withIndex("by_team", (q) => q.eq("teamId", teamId))
    .take(LIST_LIMIT);
  const rows = await Promise.all(
    members.map(async (member) => {
      const [user, profile] = await Promise.all([
        ctx.db.get(member.userId),
        ctx.db
          .query("workProfiles")
          .withIndex("by_team_and_user", (q) =>
            q.eq("teamId", teamId).eq("userId", member.userId),
          )
          .first(),
      ]);
      if (!user) return [];
      return [
        {
          userId: member.userId,
          name: displayName(user),
          role: profile?.role ?? user.role ?? null,
          headline: profile?.headline ?? "",
          owns: profile?.owns ?? "",
          askMeAbout: profile?.askMeAbout ?? "",
        },
      ];
    }),
  );
  const out = rows.flat();
  out.sort((a, b) => a.name.localeCompare(b.name));
  return out;
}

/** MCP roster: every team the agent user shares with at least one other person. */
export const listForAgent = internalQuery({
  args: { userId: v.string() },
  returns: v.array(
    v.object({
      teamId: v.id("teams"),
      teamName: v.string(),
      members: v.array(directoryMember),
    }),
  ),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return [];
    const memberships = await ctx.db
      .query("teamMembers")
      .withIndex("by_user", (q) => q.eq("userId", userId))
      .take(SMALL_SET_LIMIT);
    const teams = await Promise.all(
      memberships.map(async (membership) => {
        const team = await ctx.db.get(membership.teamId);
        if (!team) return [];
        if (!(await teamHasOtherMembers(ctx, team._id, userId))) return [];
        return [
          {
            teamId: team._id,
            teamName: team.name,
            members: await listDirectoryForTeam(ctx, team._id),
          },
        ];
      }),
    );
    return teams.flat();
  },
});
