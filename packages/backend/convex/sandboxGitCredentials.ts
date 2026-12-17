import { v } from "convex/values";
import type { GenericDatabaseReader } from "convex/server";
import { internalMutation, internalQuery } from "./_generated/server";
import type { DataModel, Doc, Id } from "./_generated/dataModel";
import {
  isSameGitHubRepo,
  resolveSiblingReadAccess,
} from "./_githubRepos/sandboxRead";
import {
  isInstallationAllowed,
  parseRepoPath,
} from "./_sandbox_runtime/gitCredentialsPath";
import { isReadOnlySandboxOwner } from "./_sessions/owner";
import { hasRepoAccess } from "./functions";
import { SMALL_SET_LIMIT } from "./_shared/readLimits";

/** Recheck access and the current session generation on each sandbox MCP call. */
export const activeSessionAccess = internalQuery({
  args: {
    sessionId: v.string(),
    repoId: v.string(),
    sandboxId: v.string(),
    clerkId: v.string(),
    attempt: v.number(),
  },
  returns: v.boolean(),
  handler: async (ctx, args) => {
    const sessionId = ctx.db.normalizeId("sessions", args.sessionId);
    if (!sessionId) return false;
    const [session, user] = await Promise.all([
      ctx.db.get(sessionId),
      ctx.db.query("users").withIndex("by_clerk_id", q => q.eq("clerkId", args.clerkId)).unique(),
    ]);
    if (!session || !user || session.archive || session.repoId !== args.repoId ||
        session.sandboxId !== args.sandboxId || (session.sandboxStartAttempt ?? 0) !== args.attempt ||
        (session.status !== "active" && session.status !== "starting")) return false;
    return hasRepoAccess(ctx.db, session.repoId, user._id);
  },
});

/** Upserts the credential row for a sandbox, replacing any prior secret. */
export const upsertForSandbox = internalMutation({
  args: {
    sandboxId: v.string(),
    installationId: v.number(),
    installationIds: v.optional(v.array(v.number())),
    secret: v.string(),
    repoOwner: v.string(),
    repoName: v.string(),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("sandboxGitCredentials")
      .withIndex("by_sandbox_id", (q) => q.eq("sandboxId", args.sandboxId))
      .unique();
    const merged = Array.from(
      new Set([
        ...(existing?.installationIds ?? []),
        ...(args.installationIds ?? []),
        args.installationId,
      ]),
    );
    const installationIds = merged.length > 1 ? merged : undefined;
    if (existing) {
      await ctx.db.patch(existing._id, {
        installationId: args.installationId,
        installationIds,
        secret: args.secret,
        repoOwner: args.repoOwner,
        repoName: args.repoName,
        createdAt: Date.now(),
      });
      return null;
    }
    await ctx.db.insert("sandboxGitCredentials", {
      sandboxId: args.sandboxId,
      installationId: args.installationId,
      installationIds,
      secret: args.secret,
      repoOwner: args.repoOwner,
      repoName: args.repoName,
      createdAt: Date.now(),
    });
    return null;
  },
});

function pinnedHomeRepo(
  row: Doc<"sandboxGitCredentials">,
): { owner: string; name: string } | null {
  if (row.repoOwner === undefined || row.repoName === undefined) return null;
  return { owner: row.repoOwner, name: row.repoName };
}

async function lookupSandboxOwner(
  db: GenericDatabaseReader<DataModel>,
  sandboxId: string,
): Promise<{
  userId: Id<"users">;
  repoId: Id<"githubRepos">;
  sessionId?: Id<"sessions">;
  readOnly: boolean;
  active: boolean;
} | null> {
  const session = await db
    .query("sessions")
    .withIndex("by_sandbox", (q) => q.eq("sandboxId", sandboxId))
    .first();
  if (session) {
    return {
      userId: session.userId,
      repoId: session.repoId,
      sessionId: session._id,
      readOnly: isReadOnlySandboxOwner(session.owner),
      active: !session.archive && (session.status === "active" || session.status === "starting"),
    };
  }

  return null;
}

async function readOnlyCredential(
  db: GenericDatabaseReader<DataModel>,
  entity: { userId: Id<"users">; repoId: Id<"githubRepos"> },
  sandboxId: string,
  requested: { owner: string; name: string } | null,
) {
  const homeRepo = await db.get(entity.repoId);
  if (!homeRepo) {
    return { kind: "denied" as const, reason: "home repository missing" };
  }
  const target =
    requested === null || isSameGitHubRepo(homeRepo, requested)
      ? homeRepo
      : await resolveSiblingReadAccess(
          db,
          entity.userId,
          entity.repoId,
          requested.owner,
          requested.name,
        );
  if (!target) {
    return {
      kind: "denied" as const,
      reason: `no access to ${requested?.owner}/${requested?.name}`,
    };
  }
  return {
    kind: "read_only" as const,
    installationId: target.installationId,
    owner: target.owner,
    name: target.name,
    githubId: target.githubId,
    sandboxId,
  };
}

async function linkedSessionRepo(
  db: GenericDatabaseReader<DataModel>,
  sessionId: Id<"sessions">,
  repo: { owner: string; name: string },
): Promise<Doc<"sessionRepos"> | null> {
  const rows = await db
    .query("sessionRepos")
    .withIndex("by_session", (q) => q.eq("sessionId", sessionId))
    .take(SMALL_SET_LIMIT);
  return rows.find((row) => isSameGitHubRepo(row, repo)) ?? null;
}

/**
 * Decides what token a sandbox credential request may have.
 *
 * A project coordinator's sandbox (a project-owned session) gets a read-only
 * token for whatever it may read, never a push token (`readOnlyCredential`).
 *
 * `path` is the repository git asked about (`owner/repo.git`, sent because the
 * helper sets `credential.useHttpPath`). Home and linked credentials are
 * scoped to a single repository. A linked installation must come from the
 * allow-list recorded on the credential row, so a sandbox can never mint for an
 * installation its session does not use. Any other repository gets a
 * single-repository contents-write token (clone + push, nothing else), and only
 * when the sandbox owner can reach that repository in eva and it has not opted
 * out.
 *
 * The home repository is read from the credential row first (pinned when the
 * helper is installed), so sandboxes bound to no eva entity — snapshot
 * seed-prep, ephemeral automation / test-gen / evaluation runs — can fetch and
 * push their own repository. Only sibling reads need the entity's owner.
 */
export const resolveCredentialRequest = internalQuery({
  args: { secret: v.string(), path: v.optional(v.string()) },
  returns: v.union(
    v.object({ kind: v.literal("home"), installationId: v.number(), name: v.string() }),
    v.object({
      kind: v.literal("linked"),
      installationId: v.number(),
      owner: v.string(),
      name: v.string(),
      sandboxId: v.string(),
    }),
    v.object({
      kind: v.literal("sibling"),
      installationId: v.number(),
      owner: v.string(),
      name: v.string(),
      githubId: v.optional(v.number()),
      sandboxId: v.string(),
      userId: v.id("users"),
    }),
    v.object({
      kind: v.literal("read_only"),
      installationId: v.number(),
      owner: v.string(),
      name: v.string(),
      githubId: v.optional(v.number()),
      sandboxId: v.string(),
    }),
    v.object({ kind: v.literal("denied"), reason: v.string() }),
  ),
  handler: async (ctx, args) => {
    if (!args.secret) return { kind: "denied" as const, reason: "missing secret" };
    const row = await ctx.db
      .query("sandboxGitCredentials")
      .withIndex("by_secret", (q) => q.eq("secret", args.secret))
      .unique();
    if (!row) return { kind: "denied" as const, reason: "unknown secret" };

    const requested =
      args.path === undefined ? null : parseRepoPath(args.path);

    const owner = await lookupSandboxOwner(ctx.db, row.sandboxId);
    if (owner && (!owner.active || !(await hasRepoAccess(ctx.db, owner.repoId, owner.userId)))) {
      return { kind: "denied" as const, reason: "repository access revoked" };
    }
    if (owner?.readOnly) {
      return await readOnlyCredential(ctx.db, owner, row.sandboxId, requested);
    }

    const home = owner ? await ctx.db.get(owner.repoId) : pinnedHomeRepo(row);
    if (!home) {
      return { kind: "denied" as const, reason: "home repository missing" };
    }
    if (!requested || isSameGitHubRepo(home, requested)) {
      return { kind: "home" as const, installationId: row.installationId, name: home.name };
    }

    const entity = owner;
    if (!entity) {
      return {
        kind: "denied" as const,
        reason: `sandbox ${row.sandboxId} not bound to an entity (asked for ${requested.owner}/${requested.name})`,
      };
    }

    const linked = entity.sessionId
      ? await linkedSessionRepo(ctx.db, entity.sessionId, requested)
      : null;
    if (linked && isInstallationAllowed(linked.installationId, row)) {
      if (!(await hasRepoAccess(ctx.db, linked.repoId, entity.userId))) {
        return { kind: "denied" as const, reason: "linked repository access revoked" };
      }
      return {
        kind: "linked" as const,
        installationId: linked.installationId,
        owner: linked.owner,
        name: linked.name,
        sandboxId: row.sandboxId,
      };
    }

    const sibling = await resolveSiblingReadAccess(
      ctx.db,
      entity.userId,
      entity.repoId,
      requested.owner,
      requested.name,
    );
    if (!sibling) {
      return {
        kind: "denied" as const,
        reason: `no access to ${requested.owner}/${requested.name}`,
      };
    }

    return {
      kind: "sibling" as const,
      installationId: sibling.installationId,
      owner: sibling.owner,
      name: sibling.name,
      githubId: sibling.githubId,
      sandboxId: row.sandboxId,
      userId: entity.userId,
    };
  },
});

/** Stops clear the secret but retain linked installation IDs. Deletion removes the row. */
export const deleteBySandboxId = internalMutation({
  args: { sandboxId: v.string(), issuedBefore: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("sandboxGitCredentials")
      .withIndex("by_sandbox_id", (q) => q.eq("sandboxId", args.sandboxId))
      .unique();
    if (!existing) return null;
    if (args.issuedBefore === undefined) {
      await ctx.db.delete(existing._id);
    } else if (existing.createdAt <= args.issuedBefore) {
      await ctx.db.patch(existing._id, { secret: "" });
    }
    return null;
  },
});
