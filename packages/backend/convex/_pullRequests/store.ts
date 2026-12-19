import { READ_PAGE_SIZE, pagedReader, readAllPages } from "../_shared/readLimits";
import type { Infer } from "convex/values";
import { reconcileTaskCloseTimes } from "../_agentTasks/closeTimes";
import {
  combineRepoPrStates,
  isLivePrState,
  type LivePrState,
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
} from "../_git/branchNames";
import { EVA_BRANCH_PREFIX } from "@eva/shared/branchPublish";
import { extractPrNumber } from "../_github/prUrl";
import { isEntityArchived, isEntityDeleted } from "../numId";
import { sessionIdOfTask } from "../_sessions/record";
import { internal } from "../_generated/api";
import { isSessionArchived } from "../_sessions/archive";
import { newPrWatch } from "./watchEvaluate";
import {
  schedulePrLifecycleActions,
  type PrLifecycleTransition,
} from "../_github/prLifecycleActions";
import { CHAT_ENTITY_KINDS, type ChatEntityKind } from "../_validators/enums";
import type { SiblingPr } from "../prBody";

export type PrOwner = Infer<typeof prOwnerValidator>;
export type PrState = Infer<typeof prStateValidator>;
export type PrOrigin = Infer<typeof prOriginValidator>;

/** Who a PR belongs to: a session (every piece of work) or a project's own branch. */
export type PrOwnerRef = Infer<typeof prOwnerRefValidator>;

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

/**
 * The owner a stored PR row summarises into. Null for a task-owned row: old
 * shape until tasksIntoSessions runs (the migration re-points it to its session).
 */
export function ownerRef(owner: PrOwner): PrOwnerRef | null {
  if (owner.kind === "session") {
    return { kind: "session", sessionId: owner.sessionId };
  }
  if (owner.kind === "task") return null;
  return { kind: "project", projectId: owner.projectId };
}

function sameOwner(a: PrOwnerRef, b: PrOwner): boolean {
  if (a.kind === "session") {
    return b.kind === "session" && b.sessionId === a.sessionId;
  }
  return b.kind === "project" && b.projectId === a.projectId;
}

async function syncRowOwnerPrSummary(ctx: MutationCtx, owner: PrOwner): Promise<void> {
  const ref = ownerRef(owner);
  if (ref) await syncOwnerPrSummary(ctx, ref);
}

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

export async function findPrimaryPullRequest(
  db: DatabaseReader,
  owner: PrOwnerRef,
): Promise<Doc<"pullRequests"> | null> {
  const rows = await listOwnerPullRequests(db, owner);
  return rows.find((row) => row.primary) ?? null;
}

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

function summariseTaskPullRequests(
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

function isLinkedRepoPullRequest(row: Pick<Doc<"pullRequests">, "owner">): boolean {
  return row.owner.kind === "session" && row.owner.sessionRepoId !== undefined;
}

/** A session's PRs in its linked repos (one per extra repo it edits). */
export async function listLinkedRepoPullRequests(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<Doc<"pullRequests">[]> {
  const rows = await listOwnerPullRequests(db, { kind: "session", sessionId });
  return rows.filter(isLinkedRepoPullRequest);
}

/** Links to a session's linked-repo PRs, for its PR body. */
export async function taskRelatedPrLinks(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<SiblingPr[]> {
  const rows = await listLinkedRepoPullRequests(db, sessionId);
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

function ownerPrSummary(owner: PrOwnerRef, rows: readonly SummaryRow[]): PrSummary {
  if (owner.kind === "project") return summarisePullRequests(rows);
  return summariseTaskPullRequests(
    rows.filter((row) => !isLinkedRepoPullRequest(row)),
    rows.filter(isLinkedRepoPullRequest),
  );
}

/** A session's PR summary: its home repo PR, combined with its linked-repo PRs. */
export async function taskPrSummary(
  db: DatabaseReader,
  sessionId: Id<"sessions">,
): Promise<PrSummary> {
  const owner: PrOwnerRef = { kind: "session", sessionId };
  return ownerPrSummary(owner, await listOwnerPullRequests(db, owner));
}

export function allPullRequestsTerminal(
  rows: readonly Pick<Doc<"pullRequests">, "state">[],
): boolean {
  return rows.length > 0 && rows.every((row) => !isLivePrState(row.state));
}

/** Writes an owner's PR summary (`prUrl`, `prState`, `prCount`) onto the session or project row. */
export async function syncOwnerPrSummary(
  ctx: MutationCtx,
  owner: PrOwnerRef,
): Promise<PrSummary> {
  const summary = ownerPrSummary(owner, await listOwnerPullRequests(ctx.db, owner));
  const doc =
    owner.kind === "session"
      ? await ctx.db.get(owner.sessionId)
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
    await reconcileTaskCloseTimes(ctx, owner.sessionId);
  } else {
    await ctx.db.patch(owner.projectId, summary);
  }
  return summary;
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
  const owner =
    existing === null || existing.owner.kind === "task" ? args.owner : existing.owner;
  const primary = args.primary || existing?.primary === true;

  if (primary) {
    const ref = ownerRef(owner);
    for (const row of ref ? await listOwnerPullRequests(ctx.db, ref) : []) {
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
      owner,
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
  await syncRowOwnerPrSummary(ctx, owner);
  return await ctx.db.get(id);
}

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

export async function activePrChat(
  ctx: MutationCtx,
  owner: PrOwner,
): Promise<{ kind: "session" | "project"; id: string; user: Doc<"users"> } | null> {
  if (owner.kind === "session") {
    const session = await ctx.db.get(owner.sessionId);
    if (!session || isSessionArchived(session) || isEntityDeleted(session)) {
      return null;
    }
    const user = await ctx.db.get(session.userId);
    return user === null ? null : { kind: "session", id: session._id, user };
  }
  if (owner.kind === "task") return null;
  const project = await ctx.db.get(owner.projectId);
  if (!project || isEntityArchived(project)) return null;
  const user = await ctx.db.get(project.userId);
  return user === null ? null : { kind: "project", id: project._id, user };
}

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
  await syncRowOwnerPrSummary(ctx, row.owner);
}

export async function setPullRequestWatch(
  ctx: MutationCtx,
  pullRequestId: Id<"pullRequests">,
  watch: Doc<"pullRequests">["watch"],
): Promise<void> {
  await ctx.db.patch(pullRequestId, { watch });
}

export async function detachPullRequest(
  ctx: MutationCtx,
  row: Doc<"pullRequests">,
): Promise<void> {
  await ctx.db.delete(row._id);
  await syncRowOwnerPrSummary(ctx, row.owner);
}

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
 * Applies a lifecycle transition to an owner's PRs: close and reopen touch
 * every PR; ready and draft touch the primary PR and Eva's linked-repo PRs.
 */
export async function applyPrLifecycleTransition(
  ctx: MutationCtx,
  owner: PrOwnerRef,
  transition: PrLifecycleTransition,
): Promise<void> {
  if (transition.kind === "close") {
    await closeLivePullRequests(ctx, owner);
    return;
  }
  if (transition.kind === "reopen") {
    await reopenArchivedPullRequests(ctx, owner, transition.asReady);
    return;
  }
  const rows = await listOwnerPullRequests(ctx.db, owner);
  const targets = rows.filter(
    (row) =>
      (row.primary && !isLinkedRepoPullRequest(row)) ||
      (isLinkedRepoPullRequest(row) && row.origin === "eva"),
  );
  for (const row of targets) {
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

type ResolvedPrOwner = {
  owner: PrOwner;
  repoId: Id<"githubRepos">;
  isMainBranch: boolean;
};

async function resolveSessionPrOwner(
  db: DatabaseReader,
  session: Doc<"sessions">,
  branch: string,
  repo: { owner: string; name: string },
): Promise<ResolvedPrOwner | null> {
  const mainBranch = session.branchName ?? buildSessionBranchName(session._id);
  if (await repoMatches(db, session.repoId, repo)) {
    return {
      owner: { kind: "session", sessionId: session._id },
      repoId: session.repoId,
      isMainBranch: branch === mainBranch,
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
    isMainBranch: branch === link.branchName,
  };
}

async function projectBranchSession(
  db: DatabaseReader,
  projectId: Id<"projects">,
  branch: string,
): Promise<Doc<"sessions"> | null> {
  const sessions = await readAllPages((cursor) =>
    pagedReader(db)
      .query("sessions")
      .withIndex("by_project_workStatus_deleted_retries", (q) =>
        q.eq("projectId", projectId),
      )
      .paginate({ cursor, numItems: READ_PAGE_SIZE }),
  );
  return (
    sessions.find(
      (session) => session.branchName === branch && session.deletedAt === undefined,
    ) ?? null
  );
}

/**
 * The owner of a PR opened from an Eva branch: `eva/session-<id>` is the
 * session (or one of its linked repos); `eva/task-<id>` is an old project
 * task branch, owned by the session the task moved into; `eva/project-<id>`
 * is the project session working on the project branch, else the project.
 * Old shape until tasksIntoSessions runs: a task id resolves to its session.
 */
export async function resolvePrOwnerFromBranch(
  db: DatabaseReader,
  args: { branch: string; repoOwner: string; repoName: string },
): Promise<ResolvedPrOwner | null> {
  const parsed = parseEvaOwnerBranch(args.branch);
  if (!parsed) return null;
  const repo = { owner: args.repoOwner, name: args.repoName };

  if (parsed.kind === "session" || parsed.kind === "task") {
    const sessionId =
      parsed.kind === "session"
        ? db.normalizeId("sessions", parsed.id)
        : await oldTaskSessionId(db, parsed.id);
    const session = sessionId ? await db.get(sessionId) : null;
    return session ? await resolveSessionPrOwner(db, session, args.branch, repo) : null;
  }

  const projectId = db.normalizeId("projects", parsed.id);
  const project = projectId ? await db.get(projectId) : null;
  if (!project) return null;
  if (!(await repoMatches(db, project.repoId, repo))) return null;
  const keeper = await projectBranchSession(db, project._id, args.branch);
  if (keeper && (await repoMatches(db, keeper.repoId, repo))) {
    return {
      owner: { kind: "session", sessionId: keeper._id },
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

async function oldTaskSessionId(
  db: DatabaseReader,
  id: string,
): Promise<Id<"sessions"> | null> {
  const taskId = db.normalizeId("agentTasks", id);
  return taskId ? ((await sessionIdOfTask(db, taskId)) ?? null) : null;
}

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
