import { v } from "convex/values";
import { internalQuery, type DatabaseReader } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { accentColorValidator, roleUserValidator } from "./validators";
import { authQuery } from "./functions";
import { getUserPresenceRow, mergeLastSeen } from "./_users/lastSeen";
import { collectDirectoryUserIds, isDirectoryPeer } from "./_users/directory";
import { resolveNotificationPrefs } from "@eva/shared/notificationRouting";
import {
  LIST_LIMIT,
  SMALL_SET_LIMIT,
  pagedReader,
  readAllPages,
  READ_PAGE_SIZE,
} from "./_shared/readLimits";

export const getInternal = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(v.object({ clerkId: v.string() }), v.null()),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user || !user.clerkId) return null;
    return { clerkId: user.clerkId };
  },
});

export const getDisplayNameInternal = internalQuery({
  args: { userId: v.id("users") },
  returns: v.union(
    v.object({
      firstName: v.optional(v.string()),
      fullName: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const user = await ctx.db.get(args.userId);
    if (!user) return null;
    return { firstName: user.firstName, fullName: user.fullName };
  },
});

/**
 * Fetches a user's profile (name, last seen) by their ID. Email and the page
 * they are on go only to the user themself and their teammates.
 */
export const get = authQuery({
  args: { id: v.id("users") },
  returns: v.union(
    v.object({
      firstName: v.optional(v.string()),
      lastName: v.optional(v.string()),
      fullName: v.optional(v.string()),
      accentColor: v.optional(accentColorValidator),
      email: v.optional(v.string()),
      role: v.optional(roleUserValidator),
      lastSeenAt: v.optional(v.number()),
      lastSeenPath: v.optional(v.string()),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const [user, presence, peer] = await Promise.all([
      ctx.db.get(args.id),
      getUserPresenceRow(ctx.db, args.id),
      isDirectoryPeer(ctx.db, ctx.userId, args.id),
    ]);
    if (!user) return null;
    const seen = mergeLastSeen(presence, user);
    return {
      firstName: user.firstName,
      lastName: user.lastName,
      fullName: user.fullName,
      accentColor: user.customTheme?.accentColor,
      email: peer ? user.email : undefined,
      role: user.role,
      lastSeenAt: seen.lastSeenAt,
      lastSeenPath: peer ? seen.lastSeenPath : undefined,
    };
  },
});

type EmailRecipient = { userId: Id<"users">; email: string; name?: string };

function toEmailRecipient(user: Doc<"users"> | null): EmailRecipient | null {
  if (!user?.email) return null;
  if (!resolveNotificationPrefs(user.notificationPrefs).email) {
    return null;
  }
  return {
    userId: user._id,
    email: user.email,
    name: user.firstName ?? user.fullName,
  };
}

/**
 * Every user with an email address who turned Product updates on, across all
 * teams. Only the weekly changelog broadcast may use this: product news is
 * opt-in, apart from notification email (which is on by default).
 */
export async function collectProductUpdateRecipients(
  db: DatabaseReader,
): Promise<EmailRecipient[]> {
  const users = await readAllPages((cursor) =>
    pagedReader(db).query("users").paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return users.flatMap((user) =>
    user.email && resolveNotificationPrefs(user.notificationPrefs).productUpdates
      ? [{ userId: user._id, email: user.email, name: user.firstName ?? user.fullName }]
      : [],
  );
}

/** The given users that have an email address and email not turned off. */
export async function collectEmailRecipientsAmong(
  db: DatabaseReader,
  userIds: ReadonlyArray<Id<"users">>,
): Promise<EmailRecipient[]> {
  const users = await Promise.all(
    [...new Set(userIds)].map((id) => db.get(id)),
  );
  return users.flatMap((user) => toEmailRecipient(user) ?? []);
}

/**
 * Email and display name for one user, the recipient lookup for the MCP
 * `send_email` tool. It ignores `notificationPrefs` because those choices
 * govern notifications and broadcasts, not mail the user's own agent was asked to send.
 */
export const getEmailRecipientById = internalQuery({
  args: { userId: v.string() },
  returns: v.union(
    v.object({ email: v.string(), name: v.optional(v.string()) }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("users", args.userId);
    if (!id) return null;
    const user = await ctx.db.get(id);
    if (!user?.email) return null;
    return { email: user.email, name: user.firstName ?? user.fullName };
  },
});

/**
 * Lists the current user's team name and all teammates, sorted by name.
 *
 * Who counts as "online" is decided by the caller from `lastSeenAt`, not here:
 * a query cannot read the clock (Convex invalidates on data, so the cached
 * result would keep whatever the clock said first), and the sidebar already
 * re-evaluates presence on its own tick.
 */
export const listTeamWithMembers = authQuery({
  args: {},
  returns: v.union(
    v.object({
      teamName: v.string(),
      logoUrl: v.optional(v.union(v.string(), v.null())),
      members: v.array(
        v.object({
          _id: v.id("users"),
          firstName: v.optional(v.string()),
          lastName: v.optional(v.string()),
          fullName: v.optional(v.string()),
          accentColor: v.optional(accentColorValidator),
          lastSeenAt: v.optional(v.number()),
          lastSeenPath: v.optional(v.string()),
        }),
      ),
    }),
    v.null(),
  ),
  handler: async (ctx) => {
    const memberships = await ctx.db
      .query("teamMembers")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .take(SMALL_SET_LIMIT);

    if (memberships.length === 0) return null;

    const teamMembership = memberships[0];
    const [team, teamMembers] = await Promise.all([
      ctx.db.get(teamMembership.teamId),
      ctx.db
        .query("teamMembers")
        .withIndex("by_team", (q) => q.eq("teamId", teamMembership.teamId))
        .take(LIST_LIMIT),
    ]);
    if (!team) return null;

    let displayName = team.name;
    if (team.isPersonal) {
      if (team.createdBy === ctx.userId) {
        displayName = "My Team";
      } else {
        const owner = await ctx.db.get(team.createdBy);
        const ownerName = owner?.firstName ?? owner?.fullName ?? "Unknown";
        displayName = `${ownerName}'s Team`;
      }
    }

    const members = (
      await Promise.all(
        teamMembers
          .filter((tm) => tm.userId !== ctx.userId)
          .map(async (tm) => {
            const [user, presence] = await Promise.all([
              ctx.db.get(tm.userId),
              getUserPresenceRow(ctx.db, tm.userId),
            ]);
            if (!user) return [];
            const seen = mergeLastSeen(presence, user);
            return [
              {
                _id: user._id,
                firstName: user.firstName,
                lastName: user.lastName,
                fullName: user.fullName,
                accentColor: user.customTheme?.accentColor,
                lastSeenAt: seen.lastSeenAt,
                lastSeenPath: seen.lastSeenPath,
              },
            ];
          }),
      )
    ).flat();

    members.sort((a, b) =>
      (a.firstName ?? a.fullName ?? "").localeCompare(
        b.firstName ?? b.fullName ?? "",
      ),
    );

    const logoUrl = team.logoStorageId
      ? await ctx.storage.getUrl(team.logoStorageId)
      : null;

    return { teamName: displayName, logoUrl, members };
  },
});

const publicProfileValidator = v.object({
  _id: v.id("users"),
  firstName: v.optional(v.string()),
  lastName: v.optional(v.string()),
  fullName: v.optional(v.string()),
  accentColor: v.optional(accentColorValidator),
  role: v.optional(roleUserValidator),
});

/** Teammates (and the caller) — not every user in the deployment. */
export const listAll = authQuery({
  args: {},
  returns: v.array(publicProfileValidator),
  handler: async (ctx) => {
    const memberships = await ctx.db
      .query("teamMembers")
      .withIndex("by_user", (q) => q.eq("userId", ctx.userId))
      .take(SMALL_SET_LIMIT);
    const memberRows = (
      await Promise.all(
        memberships.map((membership) =>
          ctx.db
            .query("teamMembers")
            .withIndex("by_team", (q) => q.eq("teamId", membership.teamId))
            .take(LIST_LIMIT),
        ),
      )
    ).flat();
    const ids = collectDirectoryUserIds(ctx.userId, memberRows);
    const users = await Promise.all([...ids].map((id) => ctx.db.get(id)));
    return toPublicProfiles(users);
  },
});

function toPublicProfiles(users: Array<Doc<"users"> | null>) {
  return users.flatMap((user) =>
    user
      ? [
          {
            _id: user._id,
            firstName: user.firstName,
            lastName: user.lastName,
            fullName: user.fullName,
            accentColor: user.customTheme?.accentColor,
            role: user.role,
          },
        ]
      : [],
  );
}

/**
 * Public profiles for specific users. Chat uses this instead of `listAll` so a
 * lastSeenAt write on one user does not re-run every transcript's directory
 * subscription.
 */
export const getMany = authQuery({
  args: { ids: v.array(v.id("users")) },
  returns: v.array(publicProfileValidator),
  handler: async (ctx, args) => {
    const ids = [...new Set(args.ids)];
    const users = await Promise.all(ids.map((id) => ctx.db.get(id)));
    return toPublicProfiles(users);
  },
});
