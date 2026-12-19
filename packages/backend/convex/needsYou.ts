import { hasActiveTaskRun, taskRunFailure } from "./_agentTasks/taskRunStatus";
import { v } from "convex/values";
import { entityHref, projectTaskPath, repoBasePath } from "@eva/shared";
import { taskHref } from "./_agentTasks/taskHref";
import {
  needsYouGroupForProjectTask,
  needsYouGroupForQuickTask,
  needsYouGroupForSession,
} from "@eva/shared/needsYou";
import { parsePendingQuestion } from "@eva/shared/pendingQuestion";
import { isNeedsYouNotification } from "@eva/shared/notificationRouting";
import { authQuery, hasRepoAccess, hasTaskAccess, isTaskVisibleTo } from "./functions";
import type { DatabaseReader } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { gatherAccessibleRepos } from "./_githubRepos/helpers";
import {
  loadProjectFactsContext,
  projectTaskFacts,
} from "./_projects/scheduler";
import { clip } from "./_projects/taskTable";
import { MAX_COORDINATOR_RETRIES, projectTaskNeedsYou, projectTaskStage } from "@eva/shared/projectStatus";
import { isSessionArchived } from "./_sessions/archive";
import { isSessionRecord } from "./_sessions/sessionTask";
import { LIST_LIMIT, SMALL_SET_LIMIT, pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";

const needsYouRowValidator = v.object({
  key: v.string(),
  group: v.union(
    v.literal("question"),
    v.literal("review"),
    v.literal("failed"),
  ),
  title: v.string(),
  detail: v.optional(v.string()),
  source: v.union(
    v.literal("project"),
    v.literal("quick_task"),
    v.literal("session"),
  ),
  projectTitle: v.optional(v.string()),
  projectId: v.optional(v.id("projects")),
  taskId: v.optional(v.id("agentTasks")),
  prUrl: v.optional(v.string()),
  href: v.optional(v.string()),
  chatTarget: v.optional(v.string()),
  threadRootId: v.optional(v.id("messages")),
  chatKey: v.string(),
  numId: v.optional(v.number()),
  notificationId: v.optional(v.id("notifications")),
  repoId: v.id("githubRepos"),
  at: v.number(),
});

export type NeedsYouRow = typeof needsYouRowValidator.type;

const PER_KIND_LIMIT = 100;

export const list = authQuery({
  args: { repoId: v.optional(v.id("githubRepos")) },
  returns: v.array(needsYouRowValidator),
  handler: async (ctx, args) => {
    const repos = await inboxRepos(ctx.db, ctx.userId, args.repoId);
    const { live, asks } = await collectNeedsYou(ctx.db, ctx.userId, repos);
    return [...live, ...asks];
  },
});

/** The repos the Inbox reads: every repo the caller can open, or the one asked for. */
export async function inboxRepos(
  db: DatabaseReader,
  userId: Id<"users">,
  repoId: Id<"githubRepos"> | undefined,
): Promise<Doc<"githubRepos">[]> {
  if (repoId === undefined) return await gatherAccessibleRepos(db, userId, false);
  if (!(await hasRepoAccess(db, repoId, userId))) return [];
  const repo = await db.get(repoId);
  return repo ? [repo] : [];
}

/**
 * The Needs you rows, split by where they come from: `live` from the state of
 * tasks, sessions and turns, `asks` from unread notifications that ask for
 * the caller in a chat. The Inbox files the two in different groups.
 */
export async function collectNeedsYou(
  db: DatabaseReader,
  userId: Id<"users">,
  repos: readonly Doc<"githubRepos">[],
  unread = unreadNotifications(db, userId),
): Promise<{ live: NeedsYouRow[]; asks: NeedsYouRow[] }> {
  const [perRepo, sessions, asks] = await Promise.all([
    Promise.all(repos.map((repo) => repoRows(db, repo, userId))),
    sessionRows(db, repos, userId),
    notificationRows(db, new Set(repos.map((repo) => repo._id)), unread),
  ]);
  return { live: [...perRepo.flat(), ...sessions], asks };
}

async function repoRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const [projects, quickTasks, questions] = await Promise.all([
    projectRows(db, repo, userId),
    quickTaskRows(db, repo, userId),
    questionRows(db, repo, userId),
  ]);
  return [...projects, ...quickTasks, ...questions];
}

const NOTIFICATION_SCAN_LIMIT = 100;

export function unreadNotifications(db: DatabaseReader, userId: Id<"users">) {
  return db.query("notifications")
    .withIndex("by_user_and_read", q => q.eq("userId", userId).eq("read", false))
    .order("desc")
    .take(NOTIFICATION_SCAN_LIMIT);
}

async function notificationRows(
  db: DatabaseReader,
  repoIds: ReadonlySet<Id<"githubRepos">>,
  notifications: Promise<Doc<"notifications">[]>,
): Promise<NeedsYouRow[]> {
  const unread = (await notifications).filter(
    (row) =>
      isNeedsYouNotification(row) &&
      row.archivedAt === undefined &&
      row.repoId !== undefined &&
      repoIds.has(row.repoId),
  );
  const sources = new Map<string, ReturnType<typeof chatSource>>();
  const rows = await Promise.all(
    unread.map(async (row): Promise<NeedsYouRow | null> => {
      const { chatTarget, repoId } = row;
      if (chatTarget === undefined || repoId === undefined) return null;
      const pending = sources.get(chatTarget) ?? chatSource(db, chatTarget);
      sources.set(chatTarget, pending);
      const source = await pending;
      if (!source) return null;
      return {
        key: `notification:${row._id}`,
        group: "question",
        title: row.title,
        detail: row.message,
        source: source.kind,
        projectTitle: source.projectTitle,
        projectId: source.projectId,
        href: row.href,
        chatTarget,
        threadRootId: row.threadRootId,
        chatKey: chatTarget,
        notificationId: row._id,
        repoId,
        at: row.remindedAt ?? row.createdAt,
      };
    }),
  );
  return rows.filter((row) => row !== null);
}

async function chatSource(
  db: DatabaseReader,
  chatTarget: string,
): Promise<{
  kind: NeedsYouRow["source"];
  projectId?: Id<"projects">;
  projectTitle?: string;
} | null> {
  const projectId = db.normalizeId("projects", chatTarget);
  if (projectId) {
    const project = await db.get(projectId);
    return project
      ? { kind: "project", projectId, projectTitle: project.title }
      : null;
  }
  const taskId = db.normalizeId("agentTasks", chatTarget);
  if (taskId) {
    const task = await db.get(taskId);
    if (!task) return null;
    if (task.projectId === undefined) return { kind: "quick_task" };
    const project = await db.get(task.projectId);
    return {
      kind: "project",
      projectId: task.projectId,
      projectTitle: project?.title,
    };
  }
  return db.normalizeId("sessions", chatTarget) ? { kind: "session" } : null;
}

async function projectCandidates(db: DatabaseReader, projectId: Id<"projects">) {
  const [reviews, retries, reports] = await Promise.all([
    readAllPages(cursor => pagedReader(db).query("agentTasks")
      .withIndex("by_project_archive_pr", q =>
        q.eq("projectId", projectId).eq("archivedAt", undefined).eq("prState", "open"))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
    readAllPages(cursor => pagedReader(db).query("agentTasks")
      .withIndex("by_project_status_archive_retries", q =>
        q.eq("projectId", projectId).eq("status", "todo").eq("archivedAt", undefined)
          .gte("coordinatorRetries", MAX_COORDINATOR_RETRIES))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
    readAllPages(cursor => pagedReader(db).query("projectTaskReports")
      .withIndex("by_project_state_kind", q =>
        q.eq("projectId", projectId).eq("state", "open").eq("kind", "ask"))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
  ]);
  const tasks = new Map([...reviews, ...retries].map(task => [task._id, task]));
  const asks = new Map<Id<"agentTasks">, Doc<"projectTaskReports">>();
  for (const report of reports) {
    if (!asks.has(report.taskId)) asks.set(report.taskId, report);
  }
  const missing = [...asks.keys()].filter(id => !tasks.has(id));
  for (const task of await Promise.all(missing.map(id => db.get(id)))) {
    if (task?.projectId === projectId && task.archivedAt === undefined) tasks.set(task._id, task);
  }
  return { asks, tasks: [...tasks.values()].sort((a, b) => a._creationTime - b._creationTime) };
}

async function projectRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const projects = await db
    .query("projects")
    .withIndex("by_repo_and_archived", (q) =>
      q.eq("repoId", repo._id).eq("archivedAt", undefined),
    )
    .take(LIST_LIMIT);
  const base = repoBasePath(repo);
  const perProject = await Promise.all(
    projects.map(async (project) => {
      const { tasks, asks } = await projectCandidates(db, project._id);
      let context: ReturnType<typeof loadProjectFactsContext> | undefined;
      const rows = await Promise.all(
        tasks.map(async (task): Promise<NeedsYouRow | null> => {
          const stage = projectTaskStage(task);
          if (stage === "cancelled" || stage === "launched") return null;
          if (!isTaskVisibleTo(task, userId)) return null;
          if (task.repoId && task.repoId !== repo._id && !(await hasTaskAccess(db, task, userId))) return null;
          const ask = asks.get(task._id);
          let group: NeedsYouRow["group"] | undefined;
          if (ask || task.status === "todo") {
            context ??= loadProjectFactsContext(db, project, Date.now());
            const facts = await projectTaskFacts(db, await context, task, ask ?? null, undefined, true);
            group = needsYouGroupForProjectTask(projectTaskNeedsYou(facts));
          } else if (stage === "in_review" && task.prState === "open" && !(await hasActiveTaskRun(db, task))) {
            group = "review";
          }
          if (!group) return null;
          const number = task.numId !== undefined ? `#${task.numId}` : undefined;
          const detail =
            group === "question" && ask
              ? clip(ask.text)
              : group === "review" && task.prUrl
                ? `PR ${prLabel(task.prUrl)}`
                : number;
          return {
            key: `${group}:${task._id}`,
            group,
            title: task.title,
            detail,
            source: "project",
            projectTitle: project.title,
            projectId: project._id,
            taskId: task._id,
            prUrl: group === "review" ? task.prUrl : undefined,
            href:
              project.numId !== undefined && task.numId !== undefined
                ? projectTaskPath(base, project.numId, task.numId)
                : undefined,
            chatTarget: String(task._id),
            chatKey: String(task._id),
            numId: task.numId,
            repoId: repo._id,
            at: task.updatedAt,
          };
        }),
      );
      return rows.filter((row) => row !== null);
    }),
  );
  return perProject.flat();
}

async function quickTaskRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const byStatus = (status: "code_review" | "business_review" | "todo") =>
    db
      .query("agentTasks")
      .withIndex("by_creator_repo_project_archive_status", (q) =>
        q.eq("createdBy", userId).eq("repoId", repo._id).eq("projectId", undefined)
          .eq("archivedAt", undefined).eq("status", status),
      )
      .order("desc")
      .take(PER_KIND_LIMIT);
  const reviews = async () => {
    const open = await db.query("agentTasks")
      .withIndex("by_repo_creator_project_archive_pr", q =>
        q.eq("repoId", repo._id).eq("createdBy", userId).eq("projectId", undefined)
          .eq("archivedAt", undefined).eq("prState", "open"))
      .take(PER_KIND_LIMIT);
    if (open.length < PER_KIND_LIMIT) {
      const candidates = open.filter(task => !isSessionRecord(task));
      return ["code_review", "business_review"].flatMap(status =>
        candidates.filter(task => task.status === status).reverse());
    }
    const buckets = await Promise.all([byStatus("code_review"), byStatus("business_review")]);
    return buckets.flat().filter(task => !isSessionRecord(task));
  };
  const [reviewTasks, todoTasks] = await Promise.all([reviews(), byStatus("todo")]);
  const failures = await Promise.all(
    todoTasks.map((task) => taskRunFailure(db, task)),
  );
  const candidates = [
    ...reviewTasks.map((task) => ({
      task,
      lastRunFailed: false,
      runError: undefined,
      at: task.updatedAt,
    })),
    ...todoTasks.map((task, index) => {
      const failure = failures[index] ?? null;
      return {
        task,
        lastRunFailed: failure !== null,
        runError: failure?.error,
        at: failure?.at ?? task.updatedAt,
      };
    }),
  ];
  const rows = await Promise.all(candidates.map(async ({ task, lastRunFailed, runError, at }): Promise<NeedsYouRow | null> => {
    const group = needsYouGroupForQuickTask({
      status: task.status,
      prState: task.prState,
      lastRunFailed,
    });
    if (!group) return null;
    return {
      key: `${group}:${task._id}`,
      group,
      title: task.title,
      detail:
        group === "review" && task.prUrl
          ? `PR ${prLabel(task.prUrl)}`
          : group === "failed"
            ? runError
            : undefined,
      source: "quick_task",
      taskId: task._id,
      prUrl: group === "review" ? task.prUrl : undefined,
      href: await taskHref(db, repo, task),
      chatTarget: String(task._id),
      chatKey: String(task._id),
      numId: task.numId,
      repoId: repo._id,
      at,
    };
  }));
  return rows.filter(row => row !== null);
}

async function sessionRows(
  db: DatabaseReader,
  repos: readonly Doc<"githubRepos">[],
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const sessions = await db
    .query("sessions")
    .withIndex("by_user_and_pr_state", (q) =>
      q.eq("userId", userId).eq("prState", "open").eq("owner.kind", "standalone")
        .eq("deletedAt", undefined).eq("archive.archivedAt", undefined),
    )
    .order("desc")
    .take(LIST_LIMIT);
  return sessions.flatMap((session): NeedsYouRow[] => {
    const repo = repoById.get(session.repoId);
    if (
      !repo ||
      session.owner.kind !== "standalone" ||
      session.deletedAt !== undefined ||
      isSessionArchived(session)
    ) {
      return [];
    }
    const group = needsYouGroupForSession(session);
    if (!group) return [];
    return [
      {
        key: `${group}:${session._id}`,
        group,
        title: session.title,
        detail: session.prUrl ? `PR ${prLabel(session.prUrl)}` : undefined,
        source: "session",
        prUrl: session.prUrl,
        href: entityHref("session", repo, session.numId),
        chatTarget: String(session._id),
        chatKey: String(session._id),
        numId: session.numId,
        repoId: repo._id,
        at: session.updatedAt ?? session._creationTime,
      },
    ];
  });
}

async function questionRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const turns = (
    await db
      .query("turns")
      .withIndex("by_repo_open", (q) =>
        q.eq("repoId", repo._id).eq("open", true),
      )
      .take(LIST_LIMIT)
  ).filter((turn) => turn.sessionId !== undefined);
  const base = repoBasePath(repo);
  const perTurn = await Promise.all(
    turns.map(async (turn): Promise<NeedsYouRow | null> => {
      const pending = await db
        .query("pendingQuestions")
        .withIndex("by_entity", (q) =>
          q.eq("entityId", String(turn.entityId)),
        )
        .take(SMALL_SET_LIMIT);
      const open = pending.find((row) => row.answer === undefined);
      if (!open || !turn.sessionId) return null;
      const session = await db.get(turn.sessionId);
      if (!session) return null;
      const question = parsePendingQuestion(open.payload)?.[0]?.question;
      const common = {
        key: `question:${open._id}`,
        group: "question" as const,
        detail: question,
        chatTarget: String(turn.entityId),
        repoId: repo._id,
        at: open.createdAt,
      };
      const owner = session.owner;
      if (owner.kind === "standalone") {
        if (session.userId !== userId) return null;
        return {
          ...common,
          title: session.title,
          source: "session",
          chatKey: String(session._id),
          numId: session.numId,
          href: entityHref("session", repo, session.numId),
        };
      }
      if (owner.kind === "projectPreview" || owner.kind === "ave") return null;
      if (owner.kind === "project") {
        const project = await db.get(owner.projectId);
        if (!project) return null;
        return {
          ...common,
          title: project.title,
          source: "project",
          projectTitle: project.title,
          projectId: project._id,
          chatKey: String(project._id),
          href: entityHref("project", repo, project.numId),
        };
      }
      const task = await db.get(owner.taskId);
      if (!task) return null;
      if (task.projectId === undefined) {
        if (task.createdBy !== userId) return null;
        return {
          ...common,
          title: task.title,
          source: "quick_task",
          taskId: task._id,
          chatKey: String(task._id),
          numId: task.numId,
          href: entityHref("session", repo, session.numId),
        };
      }
      const project = await db.get(task.projectId);
      if (!project) return null;
      return {
        ...common,
        title: task.title,
        source: "project",
        projectTitle: project.title,
        projectId: project._id,
        taskId: task._id,
        chatKey: String(task._id),
        numId: task.numId,
        href:
          project.numId !== undefined && task.numId !== undefined
            ? projectTaskPath(base, project.numId, task.numId)
            : undefined,
      };
    }),
  );
  return perTurn.filter((row) => row !== null);
}

function prLabel(prUrl: string): string {
  const number = prUrl.split("/").pop();
  return number ? `#${number}` : prUrl;
}
