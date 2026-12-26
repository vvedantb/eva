import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import { v, type Infer } from "convex/values";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { internal } from "../_generated/api";
import type { Doc } from "../_generated/dataModel";
import { prWatchValidator } from "../validators";
import { isLivePrState } from "@eva/shared";
import {
  listOwnerPullRequests,
  findPullRequestByUrl,
  setPullRequestWatch,
  startPullRequestWatch,
  activePrChat,
  type PrOwnerRef,
} from "./store";
import {
  isPrReviewDue,
  PR_NO_CI_WAIT_MS,
  PR_WATCH_CLAIM_MS,
  PR_WATCH_DEBOUNCE_MS,
  prWatchEndedAlert,
  prWatchEndValidator,
  type PrWatchEnd,
} from "./watchEvaluate";
import { autoMergeAutomation, requestAutoMerge } from "./autoMerge";
import { startPrReview } from "../_prReview/functions";
import { resolveChatParent } from "../_chat/chatParent";
import { findReposByOwnerAndName } from "../_githubRepos/helpers";
import { chatEntityKindValidator, type ChatEntityKind } from "../_validators/enums";

const AUTO_MERGE_RECHECK_MS = 5 * 60_000;

async function scheduleWatchCheck(
  ctx: MutationCtx,
  row: Doc<"pullRequests">,
  delayMs: number,
): Promise<void> {
  const watch = row.watch;
  if (watch === undefined) return;
  const now = Date.now();
  const checkAt = now + delayMs;
  if (watch.checkAt !== undefined && watch.checkAt > now && watch.checkAt <= checkAt) return;
  await setPullRequestWatch(ctx, row._id, { ...watch, checkAt });
  await ctx.scheduler.runAfter(
    delayMs,
    internal._pullRequests.watchCheck.check,
    { pullRequestId: row._id, checkAt },
  );
}

/** A PR that Eva may merge polls, because GitHub does not tell Eva when every kind of check ends. */
export const checkAgainSoon = internalMutation({
  args: { pullRequestId: v.id("pullRequests") },
  returns: v.null(),
  handler: async (ctx, { pullRequestId }) => {
    const row = await ctx.db.get(pullRequestId);
    if (row !== null && isLivePrState(row.state)) {
      await scheduleWatchCheck(ctx, row, AUTO_MERGE_RECHECK_MS);
    }
    return null;
  },
});

export const noteActivity = internalMutation({
  args: { prUrls: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { prUrls }) => {
    for (const prUrl of prUrls) {
      const row = await findPullRequestByUrl(ctx.db, prUrl);
      if (row?.watch !== undefined && isLivePrState(row.state)) {
        await scheduleWatchCheck(ctx, row, PR_WATCH_DEBOUNCE_MS);
      }
    }
    return null;
  },
});

/**
 * A commit status (Vercel and the like) reached a final state on these branch
 * heads. Statuses name no PR, so the head branch finds the watched ones; the
 * index holds only watched rows, so an unwatched branch reads nothing.
 */
export const noteHeadStatus = internalMutation({
  args: { owner: v.string(), name: v.string(), branches: v.array(v.string()) },
  returns: v.null(),
  handler: async (ctx, { owner, name, branches }) => {
    for (const branch of branches) {
      const watched = await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("pullRequests")
          .withIndex("by_head_and_watch", (q) =>
            q.eq("headBranch", branch).gt("watch.startedAt", 0),
          )
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      for (const row of watched) {
        if (!isLivePrState(row.state)) continue;
        const repo = await ctx.db.get(row.repoId);
        if (
          repo !== null &&
          repo.owner.toLowerCase() === owner.toLowerCase() &&
          repo.name.toLowerCase() === name.toLowerCase()
        ) {
          await scheduleWatchCheck(ctx, row, PR_WATCH_DEBOUNCE_MS);
        }
      }
    }
    return null;
  },
});

/**
 * A push to a branch. GitHub sends no event when a PR starts to conflict, so a
 * push to a watched PR's base branch is the cue to read its mergeability.
 */
export const noteBasePush = internalMutation({
  args: { owner: v.string(), name: v.string(), branch: v.string() },
  returns: v.null(),
  handler: async (ctx, { owner, name, branch }) => {
    const repos = await findReposByOwnerAndName(ctx.db, { owner, name });
    for (const repo of repos) {
      const watched = await readAllPages((cursor) =>
        pagedReader(ctx.db)
          .query("pullRequests")
          .withIndex("by_repo_base_and_watch", (q) =>
            q
              .eq("repoId", repo._id)
              .eq("baseBranch", branch)
              .gt("watch.startedAt", 0),
          )
          .paginate({ cursor, numItems: READ_PAGE_SIZE }),
      );
      for (const row of watched) {
        if (isLivePrState(row.state)) {
          await scheduleWatchCheck(ctx, row, PR_WATCH_DEBOUNCE_MS);
        }
      }
    }
    return null;
  },
});

function ownerFor(
  ctx: MutationCtx,
  kind: ChatEntityKind,
  id: string,
): PrOwnerRef | null {
  if (kind === "session") {
    const sessionId = ctx.db.normalizeId("sessions", id);
    return sessionId === null ? null : { kind, sessionId };
  }
  const projectId = ctx.db.normalizeId("projects", id);
  return projectId === null ? null : { kind, projectId };
}

function samePrUrl(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

const watchReplyValidator = v.union(
  v.object({
    ok: v.literal(true),
    prUrl: v.string(),
    prNumber: v.number(),
  }),
  v.object({ ok: v.literal(false), error: v.string() }),
);

export const startWatch = internalMutation({
  args: {
    kind: chatEntityKindValidator,
    id: v.string(),
    prUrl: v.optional(v.string()),
  },
  returns: watchReplyValidator,
  handler: async (ctx, args): Promise<Infer<typeof watchReplyValidator>> => {
    const owner = ownerFor(ctx, args.kind, args.id);
    if (owner === null) return { ok: false, error: "Unknown chat." };
    const rows = await listOwnerPullRequests(ctx.db, owner);
    const { prUrl } = args;
    const row =
      prUrl === undefined
        ? (rows.find((pr) => pr.primary && isLivePrState(pr.state)) ??
          rows.find((pr) => isLivePrState(pr.state)))
        : rows.find((pr) => samePrUrl(pr.prUrl, prUrl));
    if (row === undefined) {
      return {
        ok: false,
        error:
          prUrl === undefined
            ? "This chat has no open pull request to watch."
            : "That pull request is not linked to this chat. Only this chat's own pull requests can be watched; open extra ones from a side branch named after this chat's branch so Eva links them.",
      };
    }
    if (!isLivePrState(row.state)) {
      return {
        ok: false,
        error: `Pull request #${row.prNumber} is ${row.state}; there is nothing to watch.`,
      };
    }
    if (row.watch === undefined) {
      await startPullRequestWatch(ctx, row._id);
    } else {
      await setPullRequestWatch(ctx, row._id, {
        ...row.watch,
        commentWakes: 0,
        botWakes: 0,
      });
    }
    return { ok: true, prUrl: row.prUrl, prNumber: row.prNumber };
  },
});

export const stopWatchForChat = internalMutation({
  args: {
    kind: chatEntityKindValidator,
    id: v.string(),
    prUrl: v.optional(v.string()),
  },
  returns: v.array(v.object({ prUrl: v.string(), prNumber: v.number() })),
  handler: async (ctx, args) => {
    const owner = ownerFor(ctx, args.kind, args.id);
    if (owner === null) return [];
    const { prUrl } = args;
    const watched = (await listOwnerPullRequests(ctx.db, owner)).filter(
      (row) =>
        row.watch !== undefined &&
        (prUrl === undefined || samePrUrl(row.prUrl, prUrl)),
    );
    for (const row of watched) {
      await setPullRequestWatch(ctx, row._id, undefined);
    }
    return watched.map((row) => ({ prUrl: row.prUrl, prNumber: row.prNumber }));
  },
});

async function postWatchEndedAlert(
  ctx: MutationCtx,
  row: Doc<"pullRequests">,
  ended: PrWatchEnd,
): Promise<void> {
  const chat = await activePrChat(ctx, row.owner);
  if (chat === null) return;
  const parentId = await resolveChatParent(ctx.db, chat.kind, chat.id);
  if (parentId === null) return;
  await ctx.db.insert("messages", {
    parentId,
    role: "assistant",
    content: prWatchEndedAlert(row.prNumber, ended),
    timestamp: Date.now(),
    isSystemAlert: true,
  });
}

export const claimCheck = internalMutation({
  args: { pullRequestId: v.id("pullRequests"), checkAt: v.number() },
  returns: v.union(
    v.null(),
    v.object({
      watch: prWatchValidator,
      prUrl: v.string(),
      prNumber: v.number(),
      baseBranch: v.string(),
      owner: v.string(),
      name: v.string(),
      installationId: v.number(),
      target: v.object({
        kind: v.union(v.literal("session"), v.literal("project")),
        id: v.string(),
        clerkUserId: v.string(),
        ownFolder: v.boolean(),
      }),
    }),
  ),
  handler: async (ctx, { pullRequestId, checkAt }) => {
    const row = await ctx.db.get(pullRequestId);
    const watch = row?.watch;
    if (!row || watch === undefined) return null;
    const debounced = watch.checkAt === checkAt;
    const baseline =
      watch.headSha === undefined && checkAt === watch.startedAt;
    if (!debounced && !baseline) return null;
    const now = Date.now();
    if (
      watch.checkingSince !== undefined &&
      now - watch.checkingSince < PR_WATCH_CLAIM_MS
    ) {
      await scheduleWatchCheck(ctx, row, PR_WATCH_DEBOUNCE_MS);
      return null;
    }
    const repo = await ctx.db.get(row.repoId);
    const chat = await activePrChat(ctx, row.owner);
    const clerkUserId = chat?.user.clerkId;
    if (
      !isLivePrState(row.state) ||
      repo === null ||
      chat === null ||
      clerkUserId === undefined
    ) {
      await setPullRequestWatch(ctx, row._id, undefined);
      return null;
    }
    const { checkAt: due, checkingSince: _expired, ...rest } = watch;
    await setPullRequestWatch(ctx, row._id, {
      ...rest,
      ...(debounced ? {} : { checkAt: due }),
      checkingSince: now,
    });
    return {
      watch: rest,
      prUrl: row.prUrl,
      prNumber: row.prNumber,
      baseBranch: row.baseBranch ?? "the base branch",
      owner: repo.owner,
      name: repo.name,
      installationId: repo.installationId,
      target: { kind: chat.kind, id: chat.id, clerkUserId, ownFolder: chat.ownFolder },
    };
  },
});

export const recordCheck = internalMutation({
  args: {
    pullRequestId: v.id("pullRequests"),
    claimed: prWatchValidator,
    next: v.union(prWatchValidator, v.null()),
    retryInMs: v.optional(v.number()),
    ended: v.optional(prWatchEndValidator),
  },
  returns: v.null(),
  handler: async (ctx, { pullRequestId, claimed, next, retryInMs, ended }) => {
    const row = await ctx.db.get(pullRequestId);
    const current = row?.watch;
    if (!row || current === undefined || current.startedAt !== claimed.startedAt) {
      return null;
    }
    const budgetReset =
      current.commentWakes < claimed.commentWakes ||
      (current.botWakes ?? 0) < (claimed.botWakes ?? 0);
    if (next === null || (ended !== undefined && !budgetReset)) {
      await setPullRequestWatch(ctx, row._id, undefined);
      if (ended !== undefined) {
        await postWatchEndedAlert(ctx, row, ended);
      }
      return null;
    }
    const stored = {
      ...next,
      ...(budgetReset ? { commentWakes: 0, botWakes: 0 } : {}),
      ...(current.checkAt === undefined ? {} : { checkAt: current.checkAt }),
    };
    await setPullRequestWatch(ctx, row._id, stored);
    if (retryInMs !== undefined) {
      await scheduleWatchCheck(ctx, { ...row, watch: stored }, retryInMs);
      return null;
    }
    const ageMs = Date.now() - row.createdAt;
    if (stored.ciState === "none" && ageMs < PR_NO_CI_WAIT_MS) {
      await scheduleWatchCheck(ctx, { ...row, watch: stored }, PR_NO_CI_WAIT_MS - ageMs);
    }
    if (stored.headSha !== undefined && isPrReviewDue(claimed, stored, ageMs)) {
      await startPrReview(ctx, row, stored.headSha);
    }
    const checked = { ...row, watch: stored };
    if (stored.ciState === "green") {
      await requestAutoMerge(ctx, checked);
    } else if (
      stored.ciState === "pending" &&
      (await autoMergeAutomation(ctx, row)) !== null
    ) {
      await scheduleWatchCheck(ctx, checked, AUTO_MERGE_RECHECK_MS);
    }
    return null;
  },
});
