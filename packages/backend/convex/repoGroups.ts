import { v } from "convex/values";
import type { GenericDatabaseReader, StorageReader } from "convex/server";
import { internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import {
  authMutation,
  authQuery,
  getRepoWithAccess,
  hasRepoAccess,
  hasTeamAccess,
} from "./functions";
import { repoGroupFields } from "./validators";
import { LIST_LIMIT, SMALL_SET_LIMIT } from "./_shared/readLimits";
import {
  validateRepoGroupMembers,
  type RepoGroupMember,
} from "./_repoGroups/validate";

export {
  getGroupForBuild,
  setGroupSeededSnapshot,
  getGroupSnapshotForBoot,
  listGroupsByPrimaryRepo,
  listAllGroupSnapshotNames,
  scheduleGroupRebuild,
} from "./_repoGroups/snapshot";

const repoGroupMemberValidator = v.object({
  _id: v.id("githubRepos"),
  owner: v.string(),
  name: v.string(),
  rootDirectory: v.optional(v.string()),
  label: v.optional(v.string()),
  logoUrl: v.optional(v.union(v.string(), v.null())),
});

const repoGroupWithMembersValidator = v.object({
  _id: v.id("repoGroups"),
  _creationTime: v.number(),
  ...repoGroupFields,
  primaryRepo: v.union(repoGroupMemberValidator, v.null()),
  linkedRepos: v.array(repoGroupMemberValidator),
});

/** True when the caller created the group or shares the team it belongs to. */
export async function canAccessRepoGroup(
  db: GenericDatabaseReader<DataModel>,
  group: Doc<"repoGroups">,
  userId: Id<"users">,
): Promise<boolean> {
  if (group.createdBy === userId) return true;
  return group.teamId !== undefined && hasTeamAccess(db, group.teamId, userId);
}

async function getGroupWithAccess(
  db: GenericDatabaseReader<DataModel>,
  id: Id<"repoGroups">,
  userId: Id<"users">,
): Promise<Doc<"repoGroups">> {
  const group = await db.get(id);
  if (!group) throw new Error("Codebase group not found");
  if (!(await canAccessRepoGroup(db, group, userId))) {
    throw new Error("Not authorized");
  }
  return group;
}

async function loadAccessibleRepos(
  db: GenericDatabaseReader<DataModel>,
  repoIds: ReadonlyArray<Id<"githubRepos">>,
  userId: Id<"users">,
): Promise<Array<Doc<"githubRepos">>> {
  const repos: Array<Doc<"githubRepos">> = [];
  for (const repoId of repoIds) {
    repos.push(await getRepoWithAccess(db, repoId, userId));
  }
  return repos;
}

function toMember(repo: Doc<"githubRepos">): RepoGroupMember {
  return { id: String(repo._id), owner: repo.owner, name: repo.name };
}

/** Validates a primary + linked selection, throwing the rule that failed. */
export function assertValidRepoGroupMembers(
  primary: Doc<"githubRepos">,
  linked: Array<Doc<"githubRepos">>,
): void {
  const error = validateRepoGroupMembers(
    toMember(primary),
    linked.map(toMember),
  );
  if (error !== null) throw new Error(error);
}

async function toRepoSummary(storage: StorageReader, repo: Doc<"githubRepos">) {
  return {
    _id: repo._id,
    owner: repo.owner,
    name: repo.name,
    rootDirectory: repo.rootDirectory,
    label: repo.label,
    logoUrl: repo.logoStorageId
      ? await storage.getUrl(repo.logoStorageId)
      : undefined,
  };
}

function sameMembership(
  a: ReadonlyArray<Id<"githubRepos">>,
  b: ReadonlyArray<Id<"githubRepos">>,
): boolean {
  if (a.length !== b.length) return false;
  const left = a.map(String).sort();
  const right = b.map(String).sort();
  return left.every((id, index) => id === right[index]);
}

/** Creates a codebase group from a primary repo and its linked repos. */
export const create = authMutation({
  args: {
    name: v.string(),
    primaryRepoId: v.id("githubRepos"),
    linkedRepoIds: v.array(v.id("githubRepos")),
    installDependencies: v.optional(v.boolean()),
  },
  returns: v.id("repoGroups"),
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (!name) throw new Error("Name is required");
    const primary = await getRepoWithAccess(
      ctx.db,
      args.primaryRepoId,
      ctx.userId,
    );
    const linked = await loadAccessibleRepos(
      ctx.db,
      args.linkedRepoIds,
      ctx.userId,
    );
    assertValidRepoGroupMembers(primary, linked);

    const groupId = await ctx.db.insert("repoGroups", {
      name,
      createdBy: ctx.userId,
      ...(primary.teamId !== undefined ? { teamId: primary.teamId } : {}),
      primaryRepoId: args.primaryRepoId,
      linkedRepoIds: args.linkedRepoIds,
      ...(args.installDependencies !== undefined
        ? { installDependencies: args.installDependencies }
        : {}),
      createdAt: Date.now(),
    });
    await ctx.scheduler.runAfter(
      0,
      internal.repoGroupsActions.buildGroupSnapshot,
      { groupId },
    );
    return groupId;
  },
});

/** Renames a group, replaces its linked repos, or changes its install flag. */
export const update = authMutation({
  args: {
    id: v.id("repoGroups"),
    name: v.optional(v.string()),
    linkedRepoIds: v.optional(v.array(v.id("githubRepos"))),
    installDependencies: v.optional(v.boolean()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const group = await getGroupWithAccess(ctx.db, args.id, ctx.userId);
    const patch: {
      name?: string;
      linkedRepoIds?: Array<Id<"githubRepos">>;
      installDependencies?: boolean;
      seededSnapshotName?: undefined;
      seededFingerprint?: undefined;
      updatedAt: number;
    } = { updatedAt: Date.now() };
    let inputsChanged = false;

    if (args.name !== undefined) {
      const name = args.name.trim();
      if (!name) throw new Error("Name is required");
      patch.name = name;
    }

    if (args.linkedRepoIds !== undefined) {
      const primary = await getRepoWithAccess(
        ctx.db,
        group.primaryRepoId,
        ctx.userId,
      );
      const linked = await loadAccessibleRepos(
        ctx.db,
        args.linkedRepoIds,
        ctx.userId,
      );
      assertValidRepoGroupMembers(primary, linked);
      patch.linkedRepoIds = args.linkedRepoIds;
      if (!sameMembership(group.linkedRepoIds, args.linkedRepoIds)) {
        patch.seededSnapshotName = undefined;
        patch.seededFingerprint = undefined;
        inputsChanged = true;
      }
    }

    if (args.installDependencies !== undefined) {
      patch.installDependencies = args.installDependencies;
      if ((group.installDependencies !== false) !== (args.installDependencies !== false)) {
        inputsChanged = true;
      }
    }

    await ctx.db.patch(args.id, patch);
    if (inputsChanged) {
      await ctx.scheduler.runAfter(
        0,
        internal.repoGroupsActions.buildGroupSnapshot,
        { groupId: args.id },
      );
    }
    return null;
  },
});

/** Deletes a codebase group. Sessions created from it are untouched. */
export const remove = authMutation({
  args: { id: v.id("repoGroups") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const group = await getGroupWithAccess(ctx.db, args.id, ctx.userId);
    if (group.seededSnapshotName) {
      await ctx.scheduler.runAfter(
        0,
        internal.snapshotActions.deleteSeededSnapshot,
        {
          snapshotName: group.seededSnapshotName,
          repoId: group.primaryRepoId,
        },
      );
    }
    await ctx.db.delete(args.id);
    return null;
  },
});

/** Rebuilds a group's seeded snapshot on demand (e.g. after a manual retry). */
export const rebuildSnapshot = authMutation({
  args: { id: v.id("repoGroups") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await getGroupWithAccess(ctx.db, args.id, ctx.userId);
    await ctx.scheduler.runAfter(
      0,
      internal.repoGroupsActions.buildGroupSnapshot,
      { groupId: args.id },
    );
    return null;
  },
});

async function loadGroupsForUser(
  db: GenericDatabaseReader<DataModel>,
  storage: StorageReader,
  userId: Id<"users">,
) {
  const memberships = await db
    .query("teamMembers")
    .withIndex("by_user", (q) => q.eq("userId", userId))
    .take(SMALL_SET_LIMIT);
  const groupLists = await Promise.all([
    db
      .query("repoGroups")
      .withIndex("by_created_by", (q) => q.eq("createdBy", userId))
      .take(LIST_LIMIT),
    ...memberships.map((membership) =>
      db
        .query("repoGroups")
        .withIndex("by_team", (q) => q.eq("teamId", membership.teamId))
        .take(LIST_LIMIT),
    ),
  ]);

  const seen = new Set<string>();
  const groups: Array<Doc<"repoGroups">> = [];
  for (const group of groupLists.flat()) {
    if (seen.has(String(group._id))) continue;
    seen.add(String(group._id));
    groups.push(group);
  }

  return await Promise.all(
    groups.map(async (group) => {
      const primaryDoc = await db.get(group.primaryRepoId);
      const linkedDocs = await Promise.all(
        group.linkedRepoIds.map((repoId) => db.get(repoId)),
      );
      return {
        ...group,
        primaryRepo: primaryDoc ? await toRepoSummary(storage, primaryDoc) : null,
        linkedRepos: await Promise.all(
          linkedDocs
            .filter((repo): repo is Doc<"githubRepos"> => repo !== null)
            .map((repo) => toRepoSummary(storage, repo)),
        ),
      };
    }),
  );
}

export const listMine = authQuery({
  args: {},
  returns: v.array(repoGroupWithMembersValidator),
  handler: async (ctx) => await loadGroupsForUser(ctx.db, ctx.storage, ctx.userId),
});

/**
 * Same groups as `listMine`, for the `list_repos` MCP tool. Takes a plain
 * string since the MCP action layer only ever holds an untyped user id parsed
 * off a JSON response.
 */
export const listForUserInternal = internalQuery({
  args: { userId: v.string() },
  returns: v.array(repoGroupWithMembersValidator),
  handler: async (ctx, args) => {
    const userId = ctx.db.normalizeId("users", args.userId);
    if (!userId) return [];
    return await loadGroupsForUser(ctx.db, ctx.storage, userId);
  },
});

/**
 * Loads a group for `chats.start`, throwing unless the caller may use it
 * with this primary repo. Kept here so the access rule has one home.
 */
export async function getRepoGroupForSession(
  db: GenericDatabaseReader<DataModel>,
  id: Id<"repoGroups">,
  primaryRepoId: Id<"githubRepos">,
  userId: Id<"users">,
): Promise<Doc<"repoGroups">> {
  const group = await getGroupWithAccess(db, id, userId);
  if (group.primaryRepoId !== primaryRepoId) {
    throw new Error(
      "This codebase group is saved for a different primary repository",
    );
  }
  if (!(await hasRepoAccess(db, group.primaryRepoId, userId))) {
    throw new Error("Not authorized");
  }
  return group;
}
