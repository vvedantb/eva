import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import {
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { isEntityDeleted } from "./numId";
import { SANDBOX_DELETE_GRACE_MS } from "./_sandbox/deleteGrace";
import {
  READ_PAGE_SIZE,
  pagedReader,
  readAllPages,
} from "./_shared/readLimits";
import {
  clearDeletedSessionSandbox,
  isSessionArchived,
  sessionDeleteAfter,
} from "./_sessions/archive";

const SWEEP_BATCH_SIZE = 16;
const DELETE_STAGGER_MS = 2000;

function pastGrace(
  now: number,
  sandboxDeleteAfter: number | undefined,
  updatedAt: number | undefined,
): boolean {
  if (sandboxDeleteAfter !== undefined && now < sandboxDeleteAfter) {
    return false;
  }
  if (updatedAt !== undefined && now - updatedAt < SANDBOX_DELETE_GRACE_MS) {
    return false;
  }
  return true;
}

/**
 * Fired 48h after archive — deletes the sandbox if still archived + due. An
 * unarchived session has no delete time left, so it is skipped.
 */
export const maybeDeleteSessionSandbox = internalMutation({
  args: { sessionId: v.id("sessions") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const session = await ctx.db.get(args.sessionId);
    if (!session) return null;

    const deleteAfter = sessionDeleteAfter(session);
    if (deleteAfter === undefined) return null;
    if (Date.now() < deleteAfter) return null;
    if (!session.sandboxId) return null;
    if (session.status !== "closed") return null;

    await ctx.scheduler.runAfter(0, internal.sandbox.deleteSandbox, {
      sandboxId: session.sandboxId,
      repoId: session.repoId,
    });
    await clearDeletedSessionSandbox(ctx, session);
    return null;
  },
});

/**
 * One-off backlog sweep + weekly cron body. Deletes the sandboxes of archived
 * or deleted sessions whose grace has elapsed (a task's or project's sandbox is its
 * session's).
 *
 * Pass `{ skipGrace: true }` for an immediate one-off backlog clear (ignores
 * the 48h updatedAt / delete-after guards). Weekly cron leaves it unset.
 */
export const sweepDeadSandboxes = internalMutation({
  args: {
    cursor: v.optional(v.string()),
    deleted: v.optional(v.number()),
    skipGrace: v.optional(v.boolean()),
  },
  returns: v.object({ deleted: v.number(), done: v.boolean() }),
  handler: async (ctx, args) => {
    let deleted = args.deleted ?? 0;
    const now = Date.now();
    const skipGrace = args.skipGrace === true;

    const page = await ctx.db.query("sessions").paginate({
      cursor: args.cursor ?? null,
      numItems: SWEEP_BATCH_SIZE,
    });

    let staggerIndex = 0;
    for (const session of page.page) {
      if (!session.sandboxId) continue;
      if (!isSessionArchived(session) && !isEntityDeleted(session)) continue;
      if (!skipGrace && session.status !== "closed") continue;
      if (
        !skipGrace &&
        !pastGrace(
          now,
          sessionDeleteAfter(session),
          Math.max(session.updatedAt ?? 0, session.deletedAt ?? 0),
        )
      ) {
        continue;
      }

      const sandboxId = session.sandboxId;
      await ctx.scheduler.runAfter(
        staggerIndex * DELETE_STAGGER_MS,
        internal.sandbox.deleteSandbox,
        { sandboxId, repoId: session.repoId },
      );
      await clearDeletedSessionSandbox(ctx, session);
      deleted += 1;
      staggerIndex += 1;
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.sandboxCleanup.sweepDeadSandboxes, {
        cursor: page.continueCursor,
        deleted,
        skipGrace,
      });
      return { deleted, done: false };
    }

    console.log(
      `[sandboxCleanup] sweepDeadSandboxes done: deleted=${deleted} skipGrace=${skipGrace}`,
    );
    return { deleted, done: true };
  },
});

const CANDIDATE_BATCH = 16;

const liveCandidateValidator = v.object({
  kind: v.literal("session"),
  entityId: v.string(),
  sandboxId: v.string(),
  repoId: v.id("githubRepos"),
});

export const listLiveSandboxCandidates = internalQuery({
  args: { cursor: v.optional(v.string()) },
  returns: v.object({
    candidates: v.array(liveCandidateValidator),
    continueCursor: v.union(v.string(), v.null()),
    isDone: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const page = await ctx.db.query("sessions").paginate({
      cursor: args.cursor ?? null,
      numItems: CANDIDATE_BATCH,
    });
    const candidates = page.page.flatMap((session) =>
      session.sandboxId && !isSessionArchived(session)
        ? [
            {
              kind: "session" as const,
              entityId: String(session._id),
              sandboxId: session.sandboxId,
              repoId: session.repoId,
            },
          ]
        : [],
    );
    return {
      candidates,
      continueCursor: page.isDone ? null : page.continueCursor,
      isDone: page.isDone,
    };
  },
});

export const countDeadSandboxes = internalQuery({
  args: {},
  returns: v.object({
    sessionDeadWithSandbox: v.number(),
    sessionAnyWithSandbox: v.number(),
  }),
  handler: async (ctx) => {
    let sessionDeadWithSandbox = 0;
    let sessionAnyWithSandbox = 0;
    const allSessions = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("sessions")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    for (const session of allSessions) {
      if (!session.sandboxId) continue;
      sessionAnyWithSandbox++;
      if (isSessionArchived(session)) sessionDeadWithSandbox++;
    }
    return { sessionDeadWithSandbox, sessionAnyWithSandbox };
  },
});

const isApp = ({ computerId }: Doc<"githubRepos">) => computerId === undefined;

/** Every app that Eva can keep sandboxes and snapshots for. */
export const listGithubRepoIds = internalQuery({
  args: {},
  returns: v.array(v.id("githubRepos")),
  handler: async (ctx) => {
    const repos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return repos.filter(isApp).map((repo) => repo._id);
  },
});

/**
 * Repo ids the leak sweep lists Vercel VMs for. Hidden apps are skipped: they
 * start no sandboxes, and often have no Vercel project of their own, so the
 * credential lookup only fails. A VM in a Vercel project a visible sibling
 * shares is still found through that sibling.
 */
export const listVisibleGithubRepoIds = internalQuery({
  args: {},
  returns: v.array(v.id("githubRepos")),
  handler: async (ctx) => {
    const repos = await readAllPages((cursor) =>
      pagedReader(ctx.db)
        .query("githubRepos")
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    return repos.filter((repo) => isApp(repo) && repo.hidden !== true).map((repo) => repo._id);
  },
});
