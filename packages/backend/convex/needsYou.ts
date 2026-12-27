import { openQuestion } from "./_chat/openQuestion";
import { openActivity } from "./_chat/openActivity";
import { taskRunFailure } from "./_agentTasks/taskRunStatus";
import { v } from "convex/values";
import { entityHref, projectTaskPath, repoBasePath } from "@eva/shared";
import { needsYouGroupForProjectTask } from "@eva/shared/needsYou";
import { parsePendingQuestion } from "@eva/shared/pendingQuestion";
import { isNeedsYouNotification, NEEDS_YOU_TYPES } from "@eva/shared/notificationRouting";
import { authQuery, userCanAccessRepo, hasTaskAccess, isTaskVisibleTo } from "./functions";
import { askerName, askText } from "./_mentions/asks";
import { latestWaitingEmail } from "./_automations/email";
import { resolveAutomationDoc } from "./_automations/systemAutomations";
import { AVE_HREF, questionsWaitingFor } from "./routedThreads";
import { isSessionArchived } from "./_sessions/archive";
import type { DatabaseReader } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { gatherAccessibleRepos } from "./_githubRepos/helpers";
import {
  loadProjectFactsContext,
  projectTaskFacts,
  sessionStageFacts,
} from "./_projects/scheduler";
import { clip } from "./_projects/taskTable";
import { MAX_COORDINATOR_RETRIES, projectTaskNeedsYou, projectTaskStage } from "@eva/shared/projectStatus";
import {
  coordinatorProjectId,
  loadWorkSession,
  asWorkSession,
  asWorkSessions,
} from "./_sessions/record";
import { OPEN_TASK_STATUSES } from "./_validators/enums";
import { LIST_LIMIT, pagedReader, readAllPages, READ_PAGE_SIZE } from "./_shared/readLimits";

const needsYouRowValidator = v.object({
  key: v.string(),
  group: v.union(
    v.literal("question"),
    v.literal("failed"),
    v.literal("ask"),
    v.literal("decision"),
    v.literal("email"),
  ),
  title: v.string(),
  detail: v.optional(v.string()),
  source: v.union(
    v.literal("project"),
    v.literal("quick_task"),
    v.literal("session"),
    v.literal("automation"),
  ),
  projectTitle: v.optional(v.string()),
  projectId: v.optional(v.id("projects")),
  sessionId: v.optional(v.id("sessions")),
  href: v.optional(v.string()),
  chatTarget: v.optional(v.string()),
  threadRootId: v.optional(v.id("messages")),
  numId: v.optional(v.number()),
  notificationId: v.optional(v.id("notifications")),
  askedBy: v.optional(v.id("users")),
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
    const repoIds = new Set(repos.map(repo => repo._id));
    const [perRepo, notifications, routed] = await Promise.all([
      Promise.all(repos.map((repo) => repoRows(ctx.db, repo, ctx.userId))),
      notificationRows(ctx.db, repoIds, ctx.userId),
      routedQuestionRows(ctx.db, repoIds, ctx.userId),
    ]);
    const byKey = new Map<string, NeedsYouRow>();
    for (const row of [...perRepo.flat(), ...notifications, ...routed]) {
      if (!byKey.has(row.key)) byKey.set(row.key, row);
    }
    return [...byKey.values()];
  },
});

async function inboxRepos(
  db: DatabaseReader,
  userId: Id<"users">,
  repoId: Id<"githubRepos"> | undefined,
): Promise<Doc<"githubRepos">[]> {
  if (repoId === undefined) return await gatherAccessibleRepos(db, userId, false);
  const repo = await db.get(repoId);
  return repo && await userCanAccessRepo(db, repo, userId) ? [repo] : [];
}

async function repoRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const [projects, failures, questions, emails] = await Promise.all([
    projectRows(db, repo, userId),
    failedRunRows(db, repo, userId),
    questionRows(db, repo, userId),
    emailRows(db, repo, userId),
  ]);
  return [...projects, ...failures, ...questions, ...emails];
}

async function emailRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const automations = await db
    .query("automations")
    .withIndex("by_repo_deleted_creator_email", (q) =>
      q.eq("repoId", repo._id).eq("deletedAt", undefined).eq("createdBy", userId).eq("sendEmail", true),
    )
    .take(LIST_LIMIT);
  const rows = await Promise.all(
    automations.map(async (automation): Promise<NeedsYouRow | null> => {
      const email = automation.inboxEmail === undefined
        ? await latestWaitingEmail(db, automation._id)
        : automation.inboxEmail;
      if (!email) return null;
      return {
        key: `email:${automation._id}`,
        group: "email",
        title: resolveAutomationDoc(automation).title,
        detail: email.status === "draft" ? "Email draft ready to send" : "Email failed to send",
        source: "automation",
        href:
          automation.numId !== undefined
            ? `${repoBasePath(repo)}/automations/${automation.numId}/latest`
            : undefined,
        repoId: repo._id,
        at: email.at,
      };
    }),
  );
  return rows.filter((row) => row !== null);
}

async function routedQuestionRows(
  db: DatabaseReader,
  repoIds: ReadonlySet<Id<"githubRepos">>,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const threads = await questionsWaitingFor(db, userId);
  return threads
    .filter((thread) => repoIds.has(thread.repoId))
    .map((thread) => ({
      key: `routed:${thread._id}`,
      group: "question",
      title: thread.sourceTitle,
      detail: thread.title,
      source: thread.sourceKind,
      projectTitle: thread.sourceKind === "project" ? thread.sourceTitle : undefined,
      href: AVE_HREF,
      numId: thread.sourceNumId,
      repoId: thread.repoId,
      at: thread.lastMessageAt,
    }));
}

const NOTIFICATION_SCAN_LIMIT = 100;

async function unreadNotifications(
  db: DatabaseReader,
  userId: Id<"users">,
): Promise<Doc<"notifications">[]> {
  const perType = await Promise.all(
    NEEDS_YOU_TYPES.map((type) =>
      db
        .query("notifications")
        .withIndex("by_user_type_read_urgency", (q) => {
          const unread = q.eq("userId", userId).eq("type", type).eq("read", false);
          return type === "mention" ? unread.eq("urgency", "high") : unread;
        })
        .order("desc")
        .take(NOTIFICATION_SCAN_LIMIT),
    ),
  );
  return perType.flat();
}

async function notificationRows(
  db: DatabaseReader,
  repoIds: ReadonlySet<Id<"githubRepos">>,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const notifications = await unreadNotifications(db, userId);
  const unread = notifications.filter(
    (row) =>
      isNeedsYouNotification(row) &&
      row.archivedAt === undefined &&
      row.repoId !== undefined &&
      repoIds.has(row.repoId),
  );
  const person = unread.some(row => row.type === "mention") ? await db.get(userId) : null;
  const sources = new Map<string, ReturnType<typeof chatSource>>();
  const rows = await Promise.all(
    unread.map(async (row): Promise<NeedsYouRow | null> => {
      const { chatTarget, repoId } = row;
      if (chatTarget === undefined || repoId === undefined) return null;
      const pending = sources.get(chatTarget) ?? chatSource(db, chatTarget);
      sources.set(chatTarget, pending);
      const source = await pending;
      if (!source || (row.type === "decision" && source.closed)) return null;
      const asker = row.type === "mention" ? await askerName(db, row) : undefined;
      return {
        key: `notification:${row._id}`,
        ...(asker !== undefined
          ? { group: "ask", title: `${asker} asked you`, detail: askText(row, person) }
          : { group: "decision", title: row.title, detail: row.message }),
        source: source.kind,
        projectTitle: source.projectTitle,
        projectId: source.projectId,
        href: row.href,
        chatTarget,
        threadRootId: row.threadRootId,
        notificationId: row._id,
        askedBy: asker !== undefined ? row.askedBy : undefined,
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
  kind: "session" | "project";
  closed: boolean;
  projectId?: Id<"projects">;
  projectTitle?: string;
} | null> {
  const projectId = db.normalizeId("projects", chatTarget);
  if (projectId) {
    const project = await db.get(projectId);
    return project
      ? { kind: "project", closed: project.archivedAt !== undefined, projectId, projectTitle: project.title }
      : null;
  }
  const sessionId = db.normalizeId("sessions", chatTarget);
  if (!sessionId) return null;
  const session = await loadWorkSession(db, sessionId);
  const closed =
    !session || session.deletedAt !== undefined || session.workStatus === "done" || isSessionArchived(session);
  if (session?.projectId === undefined) return { kind: "session", closed };
  const project = await db.get(session.projectId);
  return {
    kind: "project",
    closed,
    projectId: session.projectId,
    projectTitle: project?.title,
  };
}

async function projectCandidates(db: DatabaseReader, projectId: Id<"projects">) {
  const [retries, reports] = await Promise.all([
    readAllPages(cursor => pagedReader(db).query("sessions")
      .withIndex("by_project_workStatus_deleted_retries", q =>
        q.eq("projectId", projectId).eq("workStatus", "todo").eq("deletedAt", undefined)
          .gte("coordinatorRetries", MAX_COORDINATOR_RETRIES))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
    readAllPages(cursor => pagedReader(db).query("projectTaskReports")
      .withIndex("by_project_state_kind", q =>
        q.eq("projectId", projectId).eq("state", "open").eq("kind", "ask"))
      .paginate({ cursor, numItems: READ_PAGE_SIZE })),
  ]);
  const sessions = new Map(
    asWorkSessions(retries).map(session => [session._id, session]),
  );
  const asks = new Map<Id<"sessions">, Doc<"projectTaskReports">>();
  for (const report of reports) {
    if (report.sessionId !== undefined && !asks.has(report.sessionId)) asks.set(report.sessionId, report);
  }
  const missing = [...asks.keys()].filter(id => !sessions.has(id));
  for (const session of await Promise.all(missing.map(id => loadWorkSession(db, id)))) {
    if (session?.projectId === projectId && session.deletedAt === undefined) sessions.set(session._id, session);
  }
  return { asks, sessions: [...sessions.values()].sort((a, b) => a._creationTime - b._creationTime) };
}

async function projectRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const groups = await Promise.all([true, undefined].map(hasInboxSources =>
    db.query("projects")
      .withIndex("by_inbox_sources", q =>
        q.eq("hasInboxSources", hasInboxSources).eq("archivedAt", undefined).eq("repoId", repo._id),
      )
      .take(LIST_LIMIT),
  ));
  const projects = groups.flat().sort((a, b) => a._creationTime - b._creationTime);
  const base = repoBasePath(repo);
  const perProject = await Promise.all(
    projects.map(async (project) => {
      const { sessions, asks } = await projectCandidates(db, project._id);
      let context: ReturnType<typeof loadProjectFactsContext> | undefined;
      const rows = await Promise.all(
        sessions.map(async (session): Promise<NeedsYouRow | null> => {
          if (projectTaskStage(sessionStageFacts(session)) === "launched") return null;
          if (!isTaskVisibleTo(session, userId)) return null;
          if (session.repoId !== repo._id && !(await hasTaskAccess(db, session, userId))) return null;
          const ask = asks.get(session._id);
          context ??= loadProjectFactsContext(db, project, Date.now());
          const facts = await projectTaskFacts(db, await context, session, ask ?? null);
          const group = needsYouGroupForProjectTask(projectTaskNeedsYou(facts));
          if (!group) return null;
          const number = session.numId !== undefined ? `#${session.numId}` : undefined;
          const detail =
            group === "question" && ask
              ? clip(ask.text)
              : number;
          return {
            key: `${group}:${session._id}`,
            group,
            title: session.title,
            detail,
            source: "project",
            projectTitle: project.title,
            projectId: project._id,
            sessionId: session._id,
            href:
              project.numId !== undefined && session.numId !== undefined
                ? projectTaskPath(base, project.numId, session.numId)
                : undefined,
            chatTarget: String(session._id),
            numId: session.numId,
            repoId: repo._id,
            at: session.updatedAt ?? session._creationTime,
          };
        }),
      );
      return rows.filter((row) => row !== null);
    }),
  );
  return perProject.flat();
}

async function failedRunRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const perStatus = await Promise.all(
    OPEN_TASK_STATUSES.flatMap(status =>
      [true, undefined].map(lastReplyFailedRun =>
        db.query("sessions")
          .withIndex("by_open_task_failure", q =>
            q.eq("projectId", undefined).eq("deletedAt", undefined).eq("workStatus", status)
              .eq("lastReplyFailedRun", lastReplyFailedRun).eq("createdBy", userId).eq("repoId", repo._id),
          )
          .order("desc")
          .take(PER_KIND_LIMIT),
      ),
    ),
  );
  const rows = await Promise.all(
    perStatus.flat().map(async (session): Promise<NeedsYouRow | null> => {
      const failure = await taskRunFailure(db, session);
      if (!failure) return null;
      return {
        key: `failed:${session._id}`,
        group: "failed",
        title: session.title,
        detail: failure.error,
        source: "quick_task",
        sessionId: session._id,
        href: entityHref("session", repo, session.numId),
        chatTarget: String(session._id),
        numId: session.numId,
        repoId: repo._id,
        at: failure.at,
      };
    }),
  );
  return rows.filter((row) => row !== null);
}

async function questionRows(
  db: DatabaseReader,
  repo: Doc<"githubRepos">,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const turns = (await openActivity(db, { repoId: repo._id, questionsOnly: true })).filter(turn => turn.sessionId !== undefined);
  const base = repoBasePath(repo);
  const perTurn = await Promise.all(
    turns.map(async (turn): Promise<NeedsYouRow | null> => {
      const open = await openQuestion(db, String(turn.entityId));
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
      const coordinatorOf = coordinatorProjectId(session);
      if (coordinatorOf !== undefined) {
        const project = await db.get(coordinatorOf);
        if (!project) return null;
        return {
          ...common,
          title: project.title,
          source: "project",
          projectTitle: project.title,
          projectId: project._id,
          href: entityHref("project", repo, project.numId),
        };
      }
      const work = asWorkSession(session);
      if (!work) return null;
      if (work.projectId === undefined) {
        if (work.userId !== userId) return null;
        return {
          ...common,
          title: work.title,
          source: "session",
          numId: work.numId,
          href: entityHref("session", repo, work.numId),
        };
      }
      const project = await db.get(work.projectId);
      if (!project) return null;
      return {
        ...common,
        title: work.title,
        source: "project",
        projectTitle: project.title,
        projectId: project._id,
        sessionId: work._id,
        numId: work.numId,
        href:
          project.numId !== undefined && work.numId !== undefined
            ? projectTaskPath(base, project.numId, work.numId)
            : undefined,
      };
    }),
  );
  return perTurn.filter((row) => row !== null);
}
