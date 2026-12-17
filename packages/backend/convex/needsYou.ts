import { taskRunFailure } from "./_agentTasks/taskRunStatus";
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
import { authQuery, hasRepoAccess, hasTaskAccess } from "./functions";
import type { DatabaseReader } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { gatherAccessibleRepos } from "./_githubRepos/helpers";
import {
  listProjectTasks,
  loadProjectFactsContext,
  projectTaskFacts,
} from "./_projects/scheduler";
import { clip } from "./_projects/taskTable";
import { projectTaskNeedsYou } from "@eva/shared/projectStatus";
import { findOpenAsk } from "./_projects/reports";
import { isSessionArchived } from "./_sessions/archive";
import { isSessionRecord } from "./_sessions/sessionTask";
import { LIST_LIMIT, SMALL_SET_LIMIT } from "./_shared/readLimits";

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
): Promise<{ live: NeedsYouRow[]; asks: NeedsYouRow[] }> {
  const [perRepo, sessions, asks] = await Promise.all([
    Promise.all(repos.map((repo) => repoRows(db, repo, userId))),
    sessionRows(db, repos, userId),
    notificationRows(db, userId, new Set(repos.map((repo) => repo._id))),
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

async function notificationRows(
  db: DatabaseReader,
  userId: Id<"users">,
  repoIds: ReadonlySet<Id<"githubRepos">>,
): Promise<NeedsYouRow[]> {
  const unread = (
    await db
      .query("notifications")
      .withIndex("by_user_and_read", (q) =>
        q.eq("userId", userId).eq("read", false),
      )
      .order("desc")
      .take(NOTIFICATION_SCAN_LIMIT)
  ).filter(
    (row) =>
      isNeedsYouNotification(row) &&
      row.archivedAt === undefined &&
      row.repoId !== undefined &&
      repoIds.has(row.repoId),
  );
  const rows = await Promise.all(
    unread.map(async (row): Promise<NeedsYouRow | null> => {
      const { chatTarget, repoId } = row;
      if (chatTarget === undefined || repoId === undefined) return null;
      const source = await chatSource(db, chatTarget);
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
  const now = Date.now();
  const perProject = await Promise.all(
    projects.map(async (project) => {
      const [tasks, context] = await Promise.all([
        listProjectTasks(db, project._id),
        loadProjectFactsContext(db, project, now),
      ]);
      const rows = await Promise.all(
        tasks.map(async (task): Promise<NeedsYouRow | null> => {
          if (!(await mayNeedYou(db, task))) return null;
          if (!(await hasTaskAccess(db, task, userId))) return null;
          const facts = await projectTaskFacts(db, context, task);
          const group = needsYouGroupForProjectTask(projectTaskNeedsYou(facts));
          if (!group) return null;
          const number = task.numId !== undefined ? `#${task.numId}` : undefined;
          const detail =
            group === "question"
              ? await openAskText(db, task._id)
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

async function openAskText(
  db: DatabaseReader,
  taskId: Id<"agentTasks">,
): Promise<string | undefined> {
  const ask = await findOpenAsk(db, taskId);
  return ask ? clip(ask.text) : undefined;
}

async function mayNeedYou(
  db: DatabaseReader,
  task: Doc<"agentTasks">,
): Promise<boolean> {
  if (task.status === "cancelled") return false;
  if (task.status === "todo" || task.prState === "open") return true;
  return (await findOpenAsk(db, task._id)) !== null;
}

async function quickTaskRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const byStatus = (status: "code_review" | "business_review" | "todo") =>
    db
      .query("agentTasks")
      .withIndex("by_repo_status_archived_and_creator", (q) =>
        q
          .eq("repoId", repo._id)
          .eq("status", status)
          .eq("archivedAt", undefined)
          .eq("createdBy", userId),
      )
      .order("desc")
      .take(PER_KIND_LIMIT);
  const [codeReview, businessReview, todo] = await Promise.all([
    byStatus("code_review"),
    byStatus("business_review"),
    byStatus("todo"),
  ]);
  const quick = (tasks: Doc<"agentTasks">[]) =>
    tasks.filter((task) => task.projectId === undefined && !isSessionRecord(task));
  const todoTasks = todo.filter((task) => task.projectId === undefined);
  const failures = await Promise.all(
    todoTasks.map((task) => taskRunFailure(db, task)),
  );
  const candidates = [
    ...quick([...codeReview, ...businessReview]).map((task) => ({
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
  const hrefs = await Promise.all(
    candidates.map(({ task }) => taskHref(db, repo, task)),
  );
  return candidates.flatMap(({ task, lastRunFailed, runError, at }, index): NeedsYouRow[] => {
    const group = needsYouGroupForQuickTask({
      status: task.status,
      prState: task.prState,
      lastRunFailed,
    });
    if (!group) return [];
    return [
      {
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
        href: hrefs[index],
        chatTarget: String(task._id),
        chatKey: String(task._id),
        numId: task.numId,
        repoId: repo._id,
        at,
      },
    ];
  });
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
      q.eq("userId", userId).eq("prState", "open"),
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
      const [pending, session] = await Promise.all([
        db
          .query("pendingQuestions")
          .withIndex("by_entity", (q) =>
            q.eq("entityId", String(turn.entityId)),
          )
          .take(SMALL_SET_LIMIT),
        turn.sessionId ? db.get(turn.sessionId) : null,
      ]);
      const open = pending.find((row) => row.answer === undefined);
      if (!open || !session) return null;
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
      if (owner.kind === "projectPreview") return null;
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
