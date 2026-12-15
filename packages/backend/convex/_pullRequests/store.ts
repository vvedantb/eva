import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { Infer } from "convex/values";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import {
  combineRepoPrStates,
  isLivePrState,
  type LivePrState,
  taskPrUrl,
} from "@eva/shared";
import type { Doc, Id } from "../_generated/dataModel";
import type { DatabaseReader, MutationCtx } from "../_generated/server";
import type {
  prOriginValidator,
  prOwnerValidator,
  prStateValidator,
} from "../validators";
import type { prOwnerRefValidator } from "../_validators/tableFields";
import {
  buildProjectBranchName,
  buildSessionBranchName,
  taskBranchName,
} from "../_git/branchNames";
import { EVA_BRANCH_PREFIX } from "@eva/shared/branchPublish";
import { extractPrNumber } from "../_github/prUrl";
import { isEntityArchived, isEntityDeleted } from "../numId";
import { internal } from "../_generated/api";
import { isSessionArchived } from "../_sessions/archive";
import { newPrWatch } from "./watchEvaluate";
import {
  schedulePrLifecycleActions,
  type PrLifecycleTransition,
} from "../_github/prLifecycleActions";
import { CHAT_ENTITY_KINDS, type ChatEntityKind } from "../_validators/enums";
import { findOwnedSession, sessionOwnerTaskId } from "../_sessions/owner";
import type { SiblingPr } from "../prBody";

/**
 * The one module that writes `pullRequests`. Every PR Eva tracks — the draft a
 * session opens, each linked repo's PR, a task run's PR, a project PR, and any
 * PR the agent opens itself on an Eva branch — is a row here, and every write
 * re-derives the owner's `prUrl` / `prState` / `prCount` summary so list rows
 * never need a join.
 */

export type PrOwner = Infer<typeof prOwnerValidator>;
export type PrState = Infer<typeof prStateValidator>;
export type PrOrigin = Infer<typeof prOriginValidator>;

/** The owner's identity alone, without the run / linked-repo detail. */
export type PrOwnerRef = Infer<typeof prOwnerRefValidator>;

/** Maps a GitHub pull_request webhook action onto a tracked state, or null. */
export function derivePrStateFromEvent(
  action: string,
  draft: boolean | undefined,
  merged: boolean | undefined,
): PrState | null {
  if (action === "closed") return merged ? "merged" : "closed";
  if (action === "converted_to_draft") return "draft";
  if (action === "ready_for_review") return "open";
  if (action === "opened" || action === "reopened") {
    return draft ? "draft" : "open";
  }
  return null;
}

export function ownerRef(owner: PrOwner): PrOwnerRef {
  if (owner.kind === "session") {
    return { kind: "session", sessionId: owner.sessionId };
  }
  if (owner.kind === "task") return { kind: "task", taskId: owner.taskId };
  return { kind: "project", projectId: owner.projectId };
}

function sameOwner(a: PrOwnerRef, b: PrOwner): boolean {
  if (a.kind === "session") {
    return b.kind === "session" && b.sessionId === a.sessionId;
  }
  if (a.kind === "task") return b.kind === "task" && b.taskId === a.taskId;
  return b.kind === "project" && b.projectId === a.projectId;
}

/**
 * Every PR the owner holds, newest first. The `by_task` index also matches
 * project rows that name the task which opened them, so rows are filtered to
 * the exact owner kind.
 */
export async function listOwnerPullRequests(
  db: DatabaseReader,
  owner: PrOwnerRef,
): Promise<Doc<"pullRequests">[]> {
  const rows =
    owner.kind === "session"
      ? await readAllPages((cursor) =>
          pagedReader(db)
            .query("pullRequests")
            .withIndex("by_session", (q) =>
              q.eq("owner.sessionId", owner.sessionId),
            )
            .paginate({ cursor, numItems: READ_PAGE_SIZE }),
        )
      : owner.kind === "task"
        ? await readAllPages((cursor) =>
            pagedReader(db)
              .query("pullRequests")
              .withIndex("by_task", (q) => q.eq("owner.taskId", owner.taskId))
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          )
        : await readAllPages((cursor) =>
            pagedReader(db)
              .query("pullRequests")
              .withIndex("by_project", (q) =>
                q.eq("owner.projectId", owner.projectId),
              )
              .paginate({ cursor, numItems: READ_PAGE_SIZE }),
          );
  return rows
    .filter((row) => sameOwner(owner, row.owner))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function findPullRequestByUrl(
  db: DatabaseReader,
  prUrl: string,
): Promise<Doc<"pullRequests"> | null> {
  return await db
    .query("pullRequests")
    .withIndex("by_pr_url", (q) => q.eq("prUrl", prUrl))
    .first();
}

/** The owner's primary PR — the one Eva's own flow opened for it. */
export async function findPrimaryPullRequest(
  db: DatabaseReader,
  owner: PrOwnerRef,
): Promise<Doc<"pullRequests"> | null> {
  const rows = await listOwnerPullRequests(db, owner);
  return rows.find((row) => row.primary) ?? null;
}

/** The live PR on a branch, if any — decides "open a PR" vs "refresh it". */
export async function findLivePullRequestOnBranch(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  headBranch: string,
): Promise<Doc<"pullRequests"> | null> {
  const rows = await readAllPages((cursor) =>
    pagedReader(db)
      .query("pullRequests")
      .withIndex("by_repo_and_head_branch", (q) =>
        q.eq("repoId", repoId).eq("headBranch", headBranch),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return rows.find((row) => isLivePrState(row.state)) ?? null;
}

export type PrSummary = {
  prUrl: string | undefined;
  prState: PrState | undefined;
  prCount: number | undefined;
};

/**
 * Rolls an owner's rows into the summary list rows draw. With one PR this is
 * exactly that PR, so single-PR owners look as they always have. With several,
 * the state stays live while any PR is live (the primary's state when it is
 * the live one), and once all are terminal reads merged if any merged.
 */
export function summarisePullRequests(
  rows: readonly Pick<
    Doc<"pullRequests">,
    "prUrl" | "state" | "primary" | "createdAt"
  >[],
): PrSummary {
  if (rows.length === 0) {
    return { prUrl: undefined, prState: undefined, prCount: undefined };
  }
  const newestFirst = [...rows].sort((a, b) => b.createdAt - a.createdAt);
  const head = newestFirst.find((row) => row.primary) ?? newestFirst[0];
  const live = rows.filter((row) => isLivePrState(row.state));
  let prState: PrState;
  if (live.length > 0) {
    prState = isLivePrState(head.state)
      ? head.state
      : live.some((row) => row.state === "open")
        ? "open"
        : "draft";
  } else {
    prState = rows.some((row) => row.state === "merged") ? "merged" : "closed";
  }
  return { prUrl: head.prUrl, prState, prCount: rows.length };
}

type SummaryRow = Pick<
  Doc<"pullRequests">,
  "prUrl" | "state" | "primary" | "createdAt" | "owner"
>;

/**
 * A multi-repo task's summary: its own PRs (the home repo) and each linked
 * repo's PR on its session (`linkedRows`), one state per repo combined by
 * `combineRepoPrStates`. So the task reads open while any repo's PR is open
 * and merged only once every repo's PR merged. With no linked rows it is
 * exactly `summarisePullRequests`.
 */
export function summariseTaskPullRequests(
  ownRows: readonly SummaryRow[],
  linkedRows: readonly SummaryRow[],
): PrSummary {
  const home = summarisePullRequests(ownRows);
  if (linkedRows.length === 0) return home;
  const byRepo = new Map<string, SummaryRow[]>();
  for (const row of linkedRows) {
    const key =
      row.owner.kind === "session" ? String(row.owner.sessionRepoId) : "";
    byRepo.set(key, [...(byRepo.get(key) ?? []), row]);
  }
  const states = [home, ...[...byRepo.values()].map(summarisePullRequests)]
    .map((summary) => summary.prState)
    .filter((state) => state !== undefined);
  return {
    prUrl: home.prUrl ?? summarisePullRequests(linkedRows).prUrl,
    prState: combineRepoPrStates(states),
    prCount: ownRows.length + linkedRows.length,
  };
}

/**
 * The linked repos' PRs of a task's session (`owner.sessionRepoId`), which
 * count toward the task. Empty for a single-repo task.
 */
export async function listTaskLinkedPullRequests(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<Doc<"pullRequests">[]> {
  const session = await findOwnedSession(db, { kind: "task", taskId });
  if (!session || (session.linkedRepoCount ?? 0) === 0) return [];
  const rows = await listOwnerPullRequests(db, {
    kind: "session",
    sessionId: session._id,
  });
  return rows.filter(
    (row) =>
      row.owner.kind === "session" && row.owner.sessionRepoId !== undefined,
  );
}

/**
 * A multi-repo task's linked repos' PRs (`listTaskLinkedPullRequests`) as the
 * "Related pull requests" links of its own PR body. Empty for a single-repo
 * task.
 */
export async function taskRelatedPrLinks(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<SiblingPr[]> {
  const rows = await listTaskLinkedPullRequests(db, taskId);
  return Promise.all(
    rows.map(async (row) => {
      const repo = await db.get(row.repoId);
      return {
        label: repo ? `${repo.owner}/${repo.name}` : `#${row.prNumber}`,
        url: row.prUrl,
      };
    }),
  );
}

/**
 * Who holds a task's PRs: the session, when the task is a standalone
 * session's record (a quick task is one); else the task itself (a project
 * task, or a quick task in the old shape until `quickTasksToSessions` runs).
 * Every writer and reader of "the task's PRs" asks here.
 */
export async function taskPrOwner(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<PrOwnerRef> {
  const session = await findOwnedSession(db, { kind: "task", taskId });
  return session?.owner.kind === "standalone"
    ? { kind: "session", sessionId: session._id }
    : { kind: "task", taskId };
}

/**
 * A task's PR summary over every repo it changes (`summariseTaskPullRequests`).
 * A standalone session's record counts its session's rows: the primary
 * repo's and each linked repo's.
 */
export async function taskPrSummary(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<PrSummary> {
  const owner = await taskPrOwner(db, taskId);
  if (owner.kind === "session") {
    const rows = await listOwnerPullRequests(db, owner);
    const isLinked = (row: Doc<"pullRequests">) =>
      row.owner.kind === "session" && row.owner.sessionRepoId !== undefined;
    return summariseTaskPullRequests(
      rows.filter((row) => !isLinked(row)),
      rows.filter(isLinked),
    );
  }
  const [own, linked] = await Promise.all([
    listOwnerPullRequests(db, owner),
    listTaskLinkedPullRequests(db, taskId),
  ]);
  return summariseTaskPullRequests(own, linked);
}

/**
 * The task a PR row counts toward through its linked repo: a `sessionRepos`
 * PR on a task's session. Undefined for every other row.
 */
export async function linkedPullRequestTaskId(
  db: DatabaseReader,
  row: Pick<Doc<"pullRequests">, "owner">,
): Promise<Id<"agentTasks"> | undefined> {
  if (row.owner.kind !== "session" || row.owner.sessionRepoId === undefined) {
    return undefined;
  }
  const session = await db.get(row.owner.sessionId);
  return session ? sessionOwnerTaskId(session) : undefined;
}

/** True once every PR the owner holds is merged or closed (and it holds one). */
export function allPullRequestsTerminal(
  rows: readonly Pick<Doc<"pullRequests">, "state">[],
): boolean {
  return rows.length > 0 && rows.every((row) => !isLivePrState(row.state));
}

/** Re-derives and writes the owner's PR summary. No-op when unchanged. */
export async function syncOwnerPrSummary(
  ctx: MutationCtx,
  owner: PrOwnerRef,
): Promise<PrSummary> {
  const rows = await listOwnerPullRequests(ctx.db, owner);
  const linked =
    owner.kind === "task"
      ? await listTaskLinkedPullRequests(ctx.db, owner.taskId)
      : [];
  const summary = summariseTaskPullRequests(rows, linked);
  if (owner.kind === "session") {
    const session = await ctx.db.get(owner.sessionId);
    const taskId = session ? sessionOwnerTaskId(session) : undefined;
    if (taskId !== undefined && (session?.linkedRepoCount ?? 0) > 0) {
      await syncOwnerPrSummary(ctx, { kind: "task", taskId });
    }
    if (session) await mirrorSessionPrSummary(ctx, session, summary);
  }
  const doc =
    owner.kind === "session"
      ? await ctx.db.get(owner.sessionId)
      : owner.kind === "task"
        ? await ctx.db.get(owner.taskId)
        : await ctx.db.get(owner.projectId);
  if (
    doc === null ||
    (doc.prUrl === summary.prUrl &&
      doc.prState === summary.prState &&
      doc.prCount === summary.prCount)
  ) {
    return summary;
  }
  if (owner.kind === "session") {
    await ctx.db.patch(owner.sessionId, summary);
  } else if (owner.kind === "task") {
    await ctx.db.patch(owner.taskId, summary);
    await reconcileTaskCloseTimes(ctx, owner.taskId);
  } else {
    await ctx.db.patch(owner.projectId, summary);
  }
  return summary;
}

/**
 * A standalone session's PR summary, copied onto its task record so the Board
 * card shows the PR. The PR rows stay on the session, which owns its page.
 */
export async function mirrorSessionPrSummary(
  ctx: MutationCtx,
  session: Pick<Doc<"sessions">, "owner">,
  summary: PrSummary,
): Promise<void> {
  if (session.owner.kind !== "standalone") return;
  const task = await ctx.db.get(session.owner.taskId);
  if (
    task === null ||
    (task.prUrl === summary.prUrl &&
      task.prState === summary.prState &&
      task.prCount === summary.prCount)
  ) {
    return;
  }
  await ctx.db.patch(task._id, summary);
  await reconcileTaskCloseTimes(ctx, task._id);
}

export type RecordPullRequestArgs = {
  owner: PrOwner;
  repoId: Id<"githubRepos">;
  prUrl: string;
  state: PrState;
  primary: boolean;
  origin: PrOrigin;
  headBranch?: string;
  baseBranch?: string;
  title?: string;
};

/**
 * Links a PR to its owner. Idempotent by URL: the first owner to claim a PR
 * keeps it, and a later Eva write upgrades a row the webhook attached first
 * (GitHub's `opened` event can beat the API call that created the PR).
 * Marking a row primary demotes the owner's previous primary.
 */
export async function recordPullRequest(
  ctx: MutationCtx,
  args: RecordPullRequestArgs,
): Promise<Doc<"pullRequests"> | null> {
  const prNumber = extractPrNumber(args.prUrl);
  if (prNumber === null) return null;
  const now = Date.now();
  const existing = await findPullRequestByUrl(ctx.db, args.prUrl);
  const owner = existing?.owner ?? args.owner;
  const primary = args.primary || existing?.primary === true;

  if (primary) {
    for (const row of await listOwnerPullRequests(ctx.db, ownerRef(owner))) {
      if (row.primary && row.prUrl !== args.prUrl) {
        await ctx.db.patch(row._id, { primary: false, updatedAt: now });
      }
    }
  }

  let id: Id<"pullRequests">;
  if (existing) {
    id = existing._id;
    await ctx.db.patch(existing._id, {
      state: args.state,
      primary,
      origin: args.origin === "eva" ? "eva" : existing.origin,
      owner: sameOwner(ownerRef(existing.owner), args.owner)
        ? args.owner
        : existing.owner,
      headBranch: args.headBranch ?? existing.headBranch,
      baseBranch: args.baseBranch ?? existing.baseBranch,
      title: args.title ?? existing.title,
      ...(isLivePrState(args.state) ? {} : { watch: undefined }),
      updatedAt: now,
    });
  } else {
    id = await ctx.db.insert("pullRequests", {
      repoId: args.repoId,
      prUrl: args.prUrl,
      prNumber,
      headBranch: args.headBranch,
      baseBranch: args.baseBranch,
      title: args.title,
      state: args.state,
      primary,
      origin: args.origin,
      owner: args.owner,
      createdAt: now,
      updatedAt: now,
    });
    if (
      isLivePrState(args.state) &&
      (await activePrChat(ctx, args.owner)) !== null
    ) {
      await startPullRequestWatch(ctx, id);
    }
  }
  await syncOwnerPrSummary(ctx, ownerRef(owner));
  return await ctx.db.get(id);
}

/**
 * Starts a fresh watch and its baseline read. The baseline is keyed by
 * `startedAt`, outside the debounce, so a webhook meanwhile cannot cancel it.
 */
export async function startPullRequestWatch(
  ctx: MutationCtx,
  pullRequestId: Id<"pullRequests">,
): Promise<void> {
  const fresh = newPrWatch(Date.now());
  await setPullRequestWatch(ctx, pullRequestId, fresh);
  await ctx.scheduler.runAfter(0, internal._pullRequests.watchCheck.check, {
    pullRequestId,
    checkAt: fresh.startedAt,
  });
}

/** The chat that holds a PR and its user, or null when it is archived or gone. */
export async function activePrChat(
  ctx: MutationCtx,
  owner: PrOwner,
): Promise<{ kind: ChatEntityKind; id: string; user: Doc<"users"> } | null> {
  if (owner.kind === "session") {
    const session = await ctx.db.get(owner.sessionId);
    if (!session || isSessionArchived(session) || isEntityDeleted(session)) {
      return null;
    }
    const user = await ctx.db.get(session.userId);
    return user === null ? null : { kind: "session", id: session._id, user };
  }
  if (owner.kind === "task") {
    const task = await ctx.db.get(owner.taskId);
    if (!task || isEntityArchived(task)) return null;
    const user = await ctx.db.get(task.createdBy);
    return user === null ? null : { kind: "task", id: task._id, user };
  }
  const project = await ctx.db.get(owner.projectId);
  if (!project || isEntityArchived(project)) return null;
  const user = await ctx.db.get(project.userId);
  return user === null ? null : { kind: "project", id: project._id, user };
}

/** Patches one row's state (and optional webhook detail), then the summary. */
export async function setPullRequestState(
  ctx: MutationCtx,
  row: Doc<"pullRequests">,
  patch: {
    state: PrState;
    stateOnArchive?: LivePrState | null;
    title?: string;
    headBranch?: string;
    baseBranch?: string;
  },
): Promise<void> {
  await ctx.db.patch(row._id, {
    state: patch.state,
    ...(patch.stateOnArchive !== undefined
      ? { stateOnArchive: patch.stateOnArchive ?? undefined }
      : {}),
    ...(patch.title !== undefined ? { title: patch.title } : {}),
    ...(patch.headBranch !== undefined ? { headBranch: patch.headBranch } : {}),
    ...(patch.baseBranch !== undefined ? { baseBranch: patch.baseBranch } : {}),
    ...(isLivePrState(patch.state) ? {} : { watch: undefined }),
    updatedAt: Date.now(),
  });
  await syncOwnerPrSummary(ctx, ownerRef(row.owner));
}

/**
 * Starts, updates or (with undefined) ends the agent's watch on a PR. Leaves
 * `updatedAt` alone: watch bookkeeping is not a change to the PR itself.
 */
export async function setPullRequestWatch(
  ctx: MutationCtx,
  pullRequestId: Id<"pullRequests">,
  watch: Doc<"pullRequests">["watch"],
): Promise<void> {
  await ctx.db.patch(pullRequestId, { watch });
}

/** Removes a row (a foreign tip-copy merge) and refreshes the summary. */
export async function detachPullRequest(
  ctx: MutationCtx,
  row: Doc<"pullRequests">,
): Promise<void> {
  await ctx.db.delete(row._id);
  await syncOwnerPrSummary(ctx, ownerRef(row.owner));
}

/** Schedules a GitHub draft/ready/close/reopen for one tracked PR. */
export async function schedulePullRequestAction(
  ctx: MutationCtx,
  row: Doc<"pullRequests">,
  transition: PrLifecycleTransition,
): Promise<void> {
  const repo = await ctx.db.get(row.repoId);
  if (!repo) return;
  await schedulePrLifecycleActions(
    ctx,
    {
      installationId: repo.installationId,
      repoOwner: repo.owner,
      repoName: repo.name,
      prNumber: row.prNumber,
    },
    transition,
  );
}

/**
 * Closes every live PR the owner holds and remembers each one's state so
 * `reopenArchivedPullRequests` can restore it. Merged PRs are left alone.
 */
export async function closeLivePullRequests(
  ctx: MutationCtx,
  owner: PrOwnerRef,
): Promise<void> {
  for (const row of await listOwnerPullRequests(ctx.db, owner)) {
    if (!isLivePrState(row.state)) continue;
    await schedulePullRequestAction(ctx, row, { kind: "close" });
    await ctx.db.patch(row._id, {
      state: "closed",
      stateOnArchive: row.state,
      watch: undefined,
      updatedAt: Date.now(),
    });
  }
  await syncOwnerPrSummary(ctx, owner);
}

/**
 * Reopens every PR `closeLivePullRequests` closed, as draft or ready again —
 * as each was, unless `asReady` says which the owner now needs.
 */
export async function reopenArchivedPullRequests(
  ctx: MutationCtx,
  owner: PrOwnerRef,
  asReady?: boolean,
): Promise<void> {
  for (const row of await listOwnerPullRequests(ctx.db, owner)) {
    if (row.stateOnArchive === undefined) continue;
    if (row.state === "merged") {
      await ctx.db.patch(row._id, { stateOnArchive: undefined });
      continue;
    }
    const ready = asReady ?? row.stateOnArchive === "open";
    await schedulePullRequestAction(ctx, row, { kind: "reopen", asReady: ready });
    await ctx.db.patch(row._id, {
      state: ready ? "open" : "draft",
      stateOnArchive: undefined,
      updatedAt: Date.now(),
    });
  }
  await syncOwnerPrSummary(ctx, owner);
}

/**
 * Pushes a task or project status change out to GitHub. Cancel closes every
 * live PR the owner holds and un-cancel reopens exactly those; draft/ready
 * follow the review phase, which belongs to the primary PR (and a
 * multi-repo task's linked repos' PRs).
 */
export async function applyPrLifecycleTransition(
  ctx: MutationCtx,
  owner: PrOwnerRef,
  transition: PrLifecycleTransition,
): Promise<void> {
  const linkedSession =
    owner.kind === "task"
      ? await findOwnedSession(ctx.db, { kind: "task", taskId: owner.taskId })
      : null;
  const linkedOwner: PrOwnerRef | null =
    linkedSession && (linkedSession.linkedRepoCount ?? 0) > 0
      ? { kind: "session", sessionId: linkedSession._id }
      : null;
  const owners = linkedOwner ? [owner, linkedOwner] : [owner];
  for (const each of owners) {
    if (transition.kind === "close") {
      await closeLivePullRequests(ctx, each);
    } else if (transition.kind === "reopen") {
      await reopenArchivedPullRequests(ctx, each, transition.asReady);
    }
  }
  if (transition.kind === "close" || transition.kind === "reopen") return;
  const primary = await findPrimaryPullRequest(ctx.db, owner);
  const linked =
    owner.kind === "task"
      ? (await listTaskLinkedPullRequests(ctx.db, owner.taskId)).filter(
          (row) => row.origin === "eva",
        )
      : [];
  for (const row of [...(primary ? [primary] : []), ...linked]) {
    if (isLivePrState(row.state)) {
      await schedulePullRequestAction(ctx, row, transition);
    }
  }
}

const EVA_OWNER_BRANCH = new RegExp(
  `^${EVA_BRANCH_PREFIX}(session|task|project)-([^-/]+)(-.+)?$`,
);

export function parseEvaOwnerBranch(
  branch: string,
): { kind: ChatEntityKind; id: string } | null {
  const match = EVA_OWNER_BRANCH.exec(branch);
  if (!match) return null;
  const kind = CHAT_ENTITY_KINDS.find((entry) => entry === match[1]);
  if (!kind) return null;
  return { kind, id: match[2] };
}

async function repoMatches(
  db: DatabaseReader,
  repoId: Id<"githubRepos"> | undefined,
  repo: { owner: string; name: string },
): Promise<boolean> {
  if (repoId === undefined) return false;
  const doc = await db.get(repoId);
  return (
    doc !== null &&
    doc.owner.toLowerCase() === repo.owner.toLowerCase() &&
    doc.name.toLowerCase() === repo.name.toLowerCase()
  );
}

/**
 * Finds who owns a PR Eva has no row for, from its head branch and the repo it
 * targets. The repo check stops a same-named branch in another repo (or the
 * wrong monorepo app row) from claiming the PR. `isMainBranch` is true when
 * the head is the owner's own branch rather than a side branch, so a PR Eva
 * opened but failed to record can be restored as the primary.
 */
export async function resolvePrOwnerFromBranch(
  db: DatabaseReader,
  args: { branch: string; repoOwner: string; repoName: string },
): Promise<{
  owner: PrOwner;
  repoId: Id<"githubRepos">;
  isMainBranch: boolean;
} | null> {
  const parsed = parseEvaOwnerBranch(args.branch);
  if (!parsed) return null;
  const repo = { owner: args.repoOwner, name: args.repoName };

  if (parsed.kind === "session") {
    const sessionId = db.normalizeId("sessions", parsed.id);
    const session = sessionId ? await db.get(sessionId) : null;
    if (!session) return null;
    const mainBranch = session.branchName ?? buildSessionBranchName(session._id);
    const isMainBranch = args.branch === mainBranch;
    if (await repoMatches(db, session.repoId, repo)) {
      const ownerTaskId = sessionOwnerTaskId(session);
      return {
        owner:
          ownerTaskId !== undefined
            ? { kind: "task", taskId: ownerTaskId }
            : { kind: "session", sessionId: session._id },
        repoId: session.repoId,
        isMainBranch,
      };
    }
    const links = await readAllPages((cursor) =>
      pagedReader(db)
        .query("sessionRepos")
        .withIndex("by_session", (q) => q.eq("sessionId", session._id))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    );
    const link = links.find(
      (row) =>
        row.owner.toLowerCase() === repo.owner.toLowerCase() &&
        row.name.toLowerCase() === repo.name.toLowerCase(),
    );
    if (!link) return null;
    return {
      owner: {
        kind: "session",
        sessionId: session._id,
        sessionRepoId: link._id,
      },
      repoId: link.repoId,
      isMainBranch: args.branch === link.branchName,
    };
  }

  if (parsed.kind === "task") {
    const taskId = db.normalizeId("agentTasks", parsed.id);
    const task = taskId ? await db.get(taskId) : null;
    if (!task || task.repoId === undefined) return null;
    if (!(await repoMatches(db, task.repoId, repo))) return null;
    const owner = await taskPrOwner(db, task._id);
    return {
      owner:
        owner.kind === "session"
          ? { kind: "session", sessionId: owner.sessionId }
          : { kind: "task", taskId: task._id },
      repoId: task.repoId,
      isMainBranch: args.branch === taskBranchName(task),
    };
  }

  const projectId = db.normalizeId("projects", parsed.id);
  const project = projectId ? await db.get(projectId) : null;
  if (!project) return null;
  if (!(await repoMatches(db, project.repoId, repo))) return null;
  const keeper = (
    await readAllPages((cursor) =>
      pagedReader(db)
        .query("agentTasks")
        .withIndex("by_project", (q) => q.eq("projectId", project._id))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }),
    )
  ).find((task) => task.branchName === args.branch && !isEntityArchived(task));
  if (keeper?.repoId !== undefined) {
    return {
      owner: { kind: "task", taskId: keeper._id },
      repoId: keeper.repoId,
      isMainBranch: true,
    };
  }
  return {
    owner: { kind: "project", projectId: project._id },
    repoId: project.repoId,
    isMainBranch:
      args.branch ===
      (project.branchName ??
        buildProjectBranchName(project._id, project.branchVersion)),
  };
}

/**
 * The PR Eva opened for one repo of a session: the primary repo's own PR when
 * `sessionRepoId` is undefined, else that linked repo's. Side-branch PRs the
 * agent opened are listed elsewhere and never stand in for a repo's PR.
 */
export function sessionRepoPullRequest(
  rows: readonly Doc<"pullRequests">[],
  sessionRepoId: Id<"sessionRepos"> | undefined,
): Doc<"pullRequests"> | undefined {
  const forRepo = rows.filter(
    (row) =>
      row.owner.kind === "session" &&
      row.owner.sessionRepoId === sessionRepoId,
  );
  return sessionRepoId === undefined
    ? forRepo.find((row) => row.primary)
    : (forRepo.find((row) => row.origin === "eva") ?? forRepo[0]);
}

/**
 * The PR a task links to (`taskPrUrl` in `@eva/shared`): its own, else its
 * project's. The project is read only when the task has no PR of its own.
 */
export async function loadTaskPrUrl(
  db: DatabaseReader,
  task: Pick<Doc<"agentTasks">, "prUrl" | "projectId">,
): Promise<string | undefined> {
  if (task.prUrl !== undefined || task.projectId === undefined) {
    return task.prUrl;
  }
  return taskPrUrl(task, (await db.get(task.projectId))?.prUrl);
}
