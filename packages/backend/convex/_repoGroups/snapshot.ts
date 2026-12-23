import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v, type Infer } from "convex/values";
import { FALLBACK_GIT_BASE_BRANCH } from "@eva/shared";
import {
  internalMutation,
  internalQuery,
  type DatabaseReader,
} from "../_generated/server";
import type { Doc } from "../_generated/dataModel";
import { internal } from "../_generated/api";

function isPresent<T>(value: T | null): value is T {
  return value !== null;
}

function memberBaseBranch(defaultBaseBranch: string | undefined): string {
  return defaultBaseBranch?.trim() || FALLBACK_GIT_BASE_BRANCH;
}

export type RepoGroupFingerprintMember = {
  repoId: string;
  defaultBaseBranch: string;
};

export type RepoGroupFingerprintInput = {
  primarySeededSnapshotName: string | null;
  members: ReadonlyArray<RepoGroupFingerprintMember>;
  installDependencies: boolean;
};

export function computeRepoGroupFingerprint(
  input: RepoGroupFingerprintInput,
): string {
  const sortedMembers = [...input.members]
    .map((member) => ({
      repoId: member.repoId,
      defaultBaseBranch: member.defaultBaseBranch,
    }))
    .sort((a, b) => (a.repoId < b.repoId ? -1 : a.repoId > b.repoId ? 1 : 0));
  const payload = JSON.stringify({
    primarySeededSnapshotName: input.primarySeededSnapshotName,
    members: sortedMembers,
    installDependencies: input.installDependencies,
  });
  let hash = 5381;
  for (let i = 0; i < payload.length; i++) {
    hash = (hash * 33) ^ payload.charCodeAt(i);
  }
  const hashHex = (hash >>> 0).toString(16).padStart(8, "0");
  const lengthHex = payload.length.toString(16).padStart(4, "0");
  return `${hashHex}${lengthHex}`;
}

const groupBuildMemberValidator = v.object({
  repoId: v.id("githubRepos"),
  owner: v.string(),
  name: v.string(),
  installationId: v.number(),
  defaultBaseBranch: v.string(),
});

const groupBuildPrimaryValidator = v.object({
  repoId: v.id("githubRepos"),
  owner: v.string(),
  name: v.string(),
  installationId: v.number(),
  seededSnapshotName: v.union(v.string(), v.null()),
});

const groupForBuildReturnValidator = v.union(
  v.object({
    group: v.object({
      primaryRepoId: v.id("githubRepos"),
      installDependencies: v.optional(v.boolean()),
      seededSnapshotName: v.optional(v.string()),
      seededFingerprint: v.optional(v.string()),
    }),
    primary: groupBuildPrimaryValidator,
    linked: v.array(groupBuildMemberValidator),
  }),
  v.null(),
);

export type GroupForBuildResult = Infer<typeof groupForBuildReturnValidator>;

export const getGroupForBuild = internalQuery({
  args: { groupId: v.id("repoGroups") },
  returns: groupForBuildReturnValidator,
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group) return null;
    const primaryDoc = await ctx.db.get(group.primaryRepoId);
    if (!primaryDoc) return null;
    const linkedDocs = await Promise.all(
      group.linkedRepoIds.map((repoId) => ctx.db.get(repoId)),
    );
    const linked = linkedDocs.filter(isPresent).map((doc) => ({
      repoId: doc._id,
      owner: doc.owner,
      name: doc.name,
      installationId: doc.installationId,
      defaultBaseBranch: memberBaseBranch(doc.defaultBaseBranch),
    }));
    return {
      group: {
        primaryRepoId: group.primaryRepoId,
        installDependencies: group.installDependencies,
        seededSnapshotName: group.seededSnapshotName,
        seededFingerprint: group.seededFingerprint,
      },
      primary: {
        repoId: primaryDoc._id,
        owner: primaryDoc.owner,
        name: primaryDoc.name,
        installationId: primaryDoc.installationId,
        seededSnapshotName: primaryDoc.seededSnapshotName ?? null,
      },
      linked,
    };
  },
});

async function currentGroupFingerprint(
  db: DatabaseReader,
  group: Doc<"repoGroups">,
): Promise<string | null> {
  const [primary, ...linkedDocs] = await Promise.all(
    [group.primaryRepoId, ...group.linkedRepoIds].map((repoId) =>
      db.get(repoId),
    ),
  );
  const linked = linkedDocs.filter(isPresent);
  if (!primary?.seededSnapshotName || linked.length !== linkedDocs.length) {
    return null;
  }
  return computeRepoGroupFingerprint({
    primarySeededSnapshotName: primary.seededSnapshotName,
    members: linked.map((doc) => ({
      repoId: String(doc._id),
      defaultBaseBranch: memberBaseBranch(doc.defaultBaseBranch),
    })),
    installDependencies: group.installDependencies !== false,
  });
}

/** Stores a built snapshot. False when the group changed since its build began. */
export const setGroupSeededSnapshot = internalMutation({
  args: {
    groupId: v.id("repoGroups"),
    seededSnapshotName: v.string(),
    seededFingerprint: v.string(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (
      !group ||
      (await currentGroupFingerprint(ctx.db, group)) !== args.seededFingerprint
    ) {
      return false;
    }
    await ctx.db.patch(args.groupId, {
      seededSnapshotName: args.seededSnapshotName,
      seededFingerprint: args.seededFingerprint,
      updatedAt: Date.now(),
    });
    return true;
  },
});

export const getGroupSnapshotForBoot = internalQuery({
  args: { groupId: v.id("repoGroups") },
  returns: v.union(v.string(), v.null()),
  handler: async (ctx, args) => {
    const group = await ctx.db.get(args.groupId);
    if (!group || !group.seededSnapshotName || !group.seededFingerprint) {
      return null;
    }
    const fingerprint = await currentGroupFingerprint(ctx.db, group);
    return fingerprint === group.seededFingerprint
      ? group.seededSnapshotName
      : null;
  },
});

export const listGroupsByPrimaryRepo = internalQuery({
  args: { primaryRepoId: v.id("githubRepos") },
  returns: v.array(v.id("repoGroups")),
  handler: async (ctx, args) => {
    const groups = await readAllPages((cursor) =>
      pagedReader(ctx.db).query("repoGroups").paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return groups
      .filter((group) => group.primaryRepoId === args.primaryRepoId)
      .map((group) => group._id);
  },
});

export const listAllGroupSnapshotNames = internalQuery({
  args: {},
  returns: v.array(v.string()),
  handler: async (ctx) => {
    const groups = await readAllPages((cursor) =>
      pagedReader(ctx.db).query("repoGroups").paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return groups
      .map((group) => group.seededSnapshotName)
      .filter((name): name is string => name !== undefined);
  },
});

export const scheduleGroupRebuild = internalMutation({
  args: { groupId: v.id("repoGroups") },
  returns: v.null(),
  handler: async (ctx, args) => {
    await ctx.scheduler.runAfter(
      0,
      internal.repoGroupsActions.buildGroupSnapshot,
      { groupId: args.groupId },
    );
    return null;
  },
});
