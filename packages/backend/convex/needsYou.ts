import { openQuestion } from "./_chat/openQuestion";
import { openActivity } from "./_chat/openActivity";
import { taskRunFailure } from "./_agentTasks/taskRunStatus";
import { v } from "convex/values";
import { entityHref, projectTaskPath, repoBasePath } from "@eva/shared";
import { needsYouGroupForProjectTask } from "@eva/shared/needsYou";
import { parsePendingQuestion } from "@eva/shared/pendingQuestion";
import { isNeedsYouNotification, NEEDS_YOU_TYPES } from "@eva/shared/notificationRouting";
import { userCanAccessRepo, hasTaskAccess, isTaskVisibleTo } from "./functions";
import { query } from "./_generated/server";
import { requireCurrentUserId } from "./_auth/currentUser";
import { assertNotInMaintenance } from "./maintenance";
import { askerName, askText } from "./_mentions/asks";
import { inboxEmails, type InboxEmail } from "./_automations/inbox";
import { getSystemAutomation } from "./_automations/systemAutomations";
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
  type WorkSession,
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

/** A repository asked for by id can be hidden but accessible, so a miss in the scope checks it directly. */
export const list = query({
  args: { repoId: v.optional(v.id("githubRepos")) },
  returns: v.array(needsYouRowValidator),
  handler: async (ctx, args) => {
    assertNotInMaintenance();
    const identity = await ctx.auth.getUserIdentity();
    const scope = identity?.subject
      ? await ctx.db.query("inboxScopes").withIndex("by_clerk", q => q.eq("clerkId", identity.subject)).unique()
      : null;
    const userId = scope?.userId ?? await requireCurrentUserId(ctx);
    const sources: InboxRepo[] = scope && (!args.repoId || scope.repoIds.includes(args.repoId))
      ? (args.repoId ? [args.repoId] : scope.repoIds).map(repoId => ({
          repoId, emails: scope.emails.filter(email => email.repoId === repoId),
        }))
      : (await inboxRepos(ctx.db, userId, args.repoId)).map(repo => ({ repoId: repo._id, repo }));
    const repoIds = new Set(sources.map(source => source.repoId));
    const [perRepo, notifications, routed] = await Promise.all([
      Promise.all(sources.map(source => repoRows(ctx.db, source, userId))),
      notificationRows(ctx.db, repoIds, userId),
      routedQuestionRows(ctx.db, repoIds, userId),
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

type InboxRepo =
  | { repoId: Id<"githubRepos">; emails: InboxEmail[] }
  | { repoId: Id<"githubRepos">; repo: Doc<"githubRepos"> };

async function repoRows(
  db: DatabaseReader,
  source: InboxRepo,
  userId: Id<"users">,
): Promise<NeedsYouRow[]> {
  const { repoId } = source;
  let pending: Promise<Doc<"githubRepos"> | null> | undefined;
  const loadRepo = () => pending ??= "repo" in source ? Promise.resolve(source.repo) : db.get(repoId);
  const [projects, failures, questions, emails] = await Promise.all([
    projectRows(db, repoId, userId, loadRepo),
    failedRunRows(db, repoId, userId, loadRepo),
    questionRows(db, repoId, userId, loadRepo),
    "emails" in source ? source.emails : inboxEmails(db, source.repo, userId),
  ]);
  return [...projects, ...failures, ...questions, ...emails.map(emailRow)];
}

function emailRow(email: InboxEmail): NeedsYouRow {
  const system = email.systemKey === undefined ? undefined : getSystemAutomation(email.systemKey);
  return {
    key: `email:${email.id}`,
    group: "email",
    title: system?.title ?? email.title,
    detail: email.failed ? "Email failed to send" : "Email draft ready to send",
    source: "automation",
    href: email.href,
    repoId: email.repoId,
    at: email.at,
  };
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

async function projectCandidates(
  db: DatabaseReader,
  projectId: Id<"projects">,
  indexed: WorkSession[] | undefined,
) {
  const [retries, reports] = await Promise.all([
    indexed ?? readAllPages(cursor => pagedReader(db).query("sessions")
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
  const missing = indexed ? [] : [...asks.keys()].filter(id => !sessions.has(id));
  for (const session of await Promise.all(missing.map(id => loadWorkSession(db, id)))) {
    if (session?.projectId === projectId && session.deletedAt === undefined) sessions.set(session._id, session);
  }
  const active = [...sessions.values()].filter(session =>
    asks.has(session._id) ||
    (session.workStatus === "todo" && (session.coordinatorRetries ?? 0) >= MAX_COORDINATOR_RETRIES));
  return { asks, sessions: active.sort((a, b) => a._creationTime - b._creationTime) };
}

async function projectRows(
  db: DatabaseReader,
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
  loadRepo: () => Promise<Doc<"githubRepos"> | null>,
): Promise<NeedsYouRow[]> {
  const [legacy, ...groups] = await Promise.all([
    db.query("projects").withIndex("by_inbox_unindexed", q =>
      q.eq("inboxIndexed", undefined).eq("archivedAt", undefined).eq("repoId", repoId),
    ).take(LIST_LIMIT),
    ...(["draft", ...OPEN_TASK_STATUSES] as const).map(status =>
      readAllPages(cursor => pagedReader(db).query("sessions")
        .withIndex("by_inbox_project_repo", q =>
          q.eq("inboxProjectRepoId", repoId).eq("deletedAt", undefined).eq("workStatus", status))
        .paginate({ cursor, numItems: READ_PAGE_SIZE }))),
  ]);
  const indexed = new Map<Id<"projects">, WorkSession[]>();
  for (const session of asWorkSessions(groups.flat())) {
    if (!session.projectId) continue;
    const tasks = indexed.get(session.projectId) ?? [];
    tasks.push(session);
    indexed.set(session.projectId, tasks);
  }
  const byId = new Map(legacy.map(project => [project._id, project]));
  if (!byId.size && !indexed.size) return [];
  const current = [...indexed.keys()].filter(id => !byId.has(id));
  const [repo, candidates] = await Promise.all([loadRepo(), Promise.all(current.map(id => db.get(id)))]);
  if (!repo) return [];
  for (const project of candidates) {
    if (project?.repoId === repoId && project.archivedAt === undefined) byId.set(project._id, project);
  }
  const projects = [...byId.values()].sort((a, b) => a._creationTime - b._creationTime);
  const base = repoBasePath(repo);
  const perProject = await Promise.all(
    projects.map(async (project) => {
      const { sessions, asks } = await projectCandidates(
        db, project._id, project.inboxIndexed ? indexed.get(project._id) : undefined,
      );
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
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
  loadRepo: () => Promise<Doc<"githubRepos"> | null>,
): Promise<NeedsYouRow[]> {
  const perStatus = await Promise.all(
    OPEN_TASK_STATUSES.flatMap(status =>
      [true, undefined].map(lastReplyFailedRun =>
        db.query("sessions")
          .withIndex("by_open_task_failure", q =>
            q.eq("projectId", undefined).eq("deletedAt", undefined).eq("workStatus", status)
              .eq("lastReplyFailedRun", lastReplyFailedRun).eq("createdBy", userId).eq("repoId", repoId),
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
      const repo = await loadRepo();
      if (!repo) return null;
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
  repoId: Id<"githubRepos">,
  userId: Id<"users">,
  loadRepo: () => Promise<Doc<"githubRepos"> | null>,
): Promise<NeedsYouRow[]> {
  const turns = (await openActivity(db, { repoId, questionsOnly: true })).filter(turn => turn.sessionId !== undefined);
  if (!turns.length) return [];
  const repo = await loadRepo();
  if (!repo) return [];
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
