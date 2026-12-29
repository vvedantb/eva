import { isSomeoneElsesPersonal } from "@eva/shared/boardAction";
import { v } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { authQuery, hasRepoAccess, isPrivateToSomeoneElse } from "../functions";
import { archivedProjectIds, filterLiveTasks } from "../numId";
import { listRepoSessionsByArchive } from "../_sessions/archive";
import { isProjectSession, isStandaloneWork } from "../_sessions/record";
import { takeMatching } from "../_shared/takeMatching";
import { pagedReader } from "../_shared/readLimits";
import {
  findRepoByPath,
  gatherAccessibleRepos,
  repoDisplayLabel,
} from "../_githubRepos/helpers";
import { resolveLogoUrl } from "../_githubRepos/logo";
import { OPEN_TASK_STATUSES } from "../_validators/enums";
import type { TaskStatus } from "@eva/shared/taskMeta";
import { getUserDisplayName } from "@eva/shared/taskDetail";
import { repoBasePath } from "@eva/shared";
import { findReadableMention, type MentionEntity } from "./findEntity";
import {
  DATA_MENTION_BADGE,
  DATA_MENTION_KINDS,
  type DataMentionKind,
} from "./dataKinds";

const dataMentionKindValidator = v.union(
  v.literal("document"),
  v.literal("session"),
  v.literal("project"),
  v.literal("quickTask"),
);

export const dataMentionItemValidator = v.object({
  kind: dataMentionKindValidator,
  id: v.string(),
  label: v.string(),
  badge: v.string(),
  description: v.optional(v.string()),
  content: v.optional(v.string()),
  numId: v.optional(v.number()),
  updatedAt: v.optional(v.number()),
  authorName: v.optional(v.string()),
  projectId: v.optional(v.id("projects")),
  prUrl: v.optional(v.string()),
  repoLabel: v.optional(v.string()),
});

export const entityValidator = v.object({
  ...dataMentionItemValidator.fields,
  repoId: v.id("githubRepos"),
  repoPath: v.string(),
});

type DataMentionItem = {
  kind: DataMentionKind;
  id: string;
  label: string;
  badge: string;
  description?: string;
  content?: string;
  numId?: number;
  updatedAt?: number;
  authorName?: string;
  projectId?: Id<"projects">;
  prUrl?: string;
  repoLabel?: string;
};

type EntityResult = DataMentionItem & {
  repoId: Id<"githubRepos">;
  repoPath: string;
};

async function cardMeta(
  db: QueryCtx["db"],
  row: { _creationTime: number; updatedAt?: number },
  authorId: Id<"users"> | undefined,
): Promise<{ updatedAt: number; authorName?: string }> {
  const author = authorId === undefined ? null : await db.get(authorId);
  return {
    updatedAt: row.updatedAt ?? row._creationTime,
    ...(author !== null ? { authorName: getUserDisplayName(author) } : {}),
  };
}

function previewOneLine(text: string, maxLength = 72): string {
  const singleLine = text.replace(/\s+/g, " ").trim();
  if (singleLine.length <= maxLength) return singleLine;
  return `${singleLine.slice(0, maxLength - 1)}…`;
}

function docDescriptionPreview(doc: {
  description?: string;
  content: string;
}): string | undefined {
  const description = doc.description?.trim();
  if (description) return previewOneLine(description);
  const content = doc.content.trim();
  return content ? previewOneLine(content) : undefined;
}

const HOME_REPO_CAP = 200;
const SEARCH_MIN_LENGTH = 2;
const SEARCH_SCAN = 10;
const SEARCH_PER_KIND = 5;

function docItem(doc: Doc<"docs">): DataMentionItem {
  const description = doc.description?.trim()
    ? previewOneLine(doc.description)
    : undefined;
  return {
    kind: "document",
    id: doc._id,
    label: doc.title,
    badge: DATA_MENTION_BADGE.document,
    ...(description !== undefined ? { description } : {}),
    ...(doc.numId !== undefined ? { numId: doc.numId } : {}),
  };
}

function sessionItem(session: Doc<"sessions">): DataMentionItem {
  return {
    kind: "session",
    id: session._id,
    label: session.title,
    badge: DATA_MENTION_BADGE.session,
    ...(session.numId !== undefined ? { numId: session.numId } : {}),
  };
}

function projectItem(project: Doc<"projects">): DataMentionItem {
  const description = project.description?.trim();
  return {
    kind: "project",
    id: project._id,
    label: project.title,
    badge: DATA_MENTION_BADGE.project,
    ...(description ? { description: previewOneLine(description) } : {}),
    ...(project.numId !== undefined ? { numId: project.numId } : {}),
  };
}

function projectSessionItem(session: Doc<"sessions">): DataMentionItem {
  const description = session.description?.trim();
  return {
    kind: "quickTask",
    id: session._id,
    label: session.title,
    badge: DATA_MENTION_BADGE.quickTask,
    ...(description ? { description: previewOneLine(description) } : {}),
    ...(session.numId !== undefined ? { numId: session.numId } : {}),
  };
}

const OPEN_STATUS_SET: ReadonlySet<TaskStatus> = new Set(
  OPEN_TASK_STATUSES,
);

function isListedProjectSession(session: Doc<"sessions">): boolean {
  return (
    session.deletedAt === undefined &&
    session.workStatus !== undefined &&
    OPEN_STATUS_SET.has(session.workStatus) &&
    isProjectSession(session)
  );
}

function isListedSession(session: Doc<"sessions">): boolean {
  return (
    session.deletedAt === undefined &&
    isStandaloneWork(session) &&
    session.archive?.archivedAt === undefined
  );
}

async function repoMentionItems(
  db: QueryCtx["db"],
  repoId: Id<"githubRepos">,
  viewerId: Id<"users">,
  cap: number,
): Promise<DataMentionItem[]> {
  const [docs, sessions, projects, archivedProjects, ...taskArrays] =
    await Promise.all([
      db
        .query("docs")
        .withIndex("by_repo_and_deleted", (q) =>
          q.eq("repoId", repoId).eq("deletedAt", undefined),
        )
        .order("desc")
        .take(cap),
      listRepoSessionsByArchive(db, repoId, viewerId, false, cap),
      db
        .query("projects")
        .withIndex("by_repo_and_archived", (q) =>
          q.eq("repoId", repoId).eq("archivedAt", undefined),
        )
        .order("desc")
        .take(cap),
      archivedProjectIds(db, repoId),
      ...OPEN_TASK_STATUSES.map((status) =>
        takeMatching(
          (cursor, numItems) =>
            pagedReader(db)
              .query("sessions")
              .withIndex("by_repo_workStatus_deleted_creator", (q) =>
                q
                  .eq("repoId", repoId)
                  .eq("workStatus", status)
                  .eq("deletedAt", undefined),
              )
              .paginate({ cursor, numItems }),
          isProjectSession,
          cap,
        ),
      ),
    ]);
  return [
    ...docs.map(docItem),
    ...sessions.map(sessionItem),
    ...projects
      .filter((project) => !isSomeoneElsesPersonal(project, viewerId))
      .map(projectItem),
    ...filterLiveTasks(taskArrays.flat(), archivedProjects).map(projectSessionItem),
  ];
}

async function searchRepoItems(
  db: QueryCtx["db"],
  repoId: Id<"githubRepos">,
  viewerId: Id<"users">,
  text: string,
): Promise<DataMentionItem[]> {
  const [docs, sessions, projects] = await Promise.all([
    db
      .query("docs")
      .withSearchIndex("search_title", (q) =>
        q.search("title", text).eq("repoId", repoId),
      )
      .take(SEARCH_SCAN),
    db
      .query("sessions")
      .withSearchIndex("search_title", (q) =>
        q.search("title", text).eq("repoId", repoId),
      )
      .take(SEARCH_SCAN),
    db
      .query("projects")
      .withSearchIndex("search_title", (q) =>
        q.search("title", text).eq("repoId", repoId),
      )
      .take(SEARCH_SCAN),
  ]);
  const openTasks = sessions.filter(isListedProjectSession);
  const liveTasks = openTasks.length > 0
    ? filterLiveTasks(openTasks, await archivedProjectIds(db, repoId))
    : openTasks;
  return [
    ...docs
      .filter((doc) => doc.deletedAt === undefined)
      .slice(0, SEARCH_PER_KIND)
      .map(docItem),
    ...sessions
      .filter((session) => isListedSession(session) && !isSomeoneElsesPersonal(session, viewerId))
      .slice(0, SEARCH_PER_KIND)
      .map(sessionItem),
    ...projects
      .filter(
        (project) =>
          project.archivedAt === undefined && !isSomeoneElsesPersonal(project, viewerId),
      )
      .slice(0, SEARCH_PER_KIND)
      .map(projectItem),
    ...liveTasks.slice(0, SEARCH_PER_KIND).map(projectSessionItem),
  ];
}

export const listData = authQuery({
  args: { repoId: v.id("githubRepos") },
  returns: v.array(dataMentionItemValidator),
  handler: async (ctx, args) => {
    if (!(await hasRepoAccess(ctx.db, args.repoId, ctx.userId))) return [];
    return await homeRepoMentionItems(ctx.db, args.repoId, ctx.userId);
  },
});

/** A repo's `#` candidates by label; the caller checks repo access. */
export async function homeRepoMentionItems(
  db: QueryCtx["db"],
  repoId: Id<"githubRepos">,
  viewerId: Id<"users">,
): Promise<DataMentionItem[]> {
  const items = await repoMentionItems(db, repoId, viewerId, HOME_REPO_CAP);
  return items.sort((a, b) => a.label.localeCompare(b.label));
}

/**
 * `#` candidates from every repo the caller can reach except `repoId`, for a
 * typed query of 2 or more characters: up to 5 title matches per kind per
 * repo. A query that matches a repo's name lists that repo's newest rows.
 * Every row carries `repoLabel`.
 */
export const searchOtherRepos = authQuery({
  args: { repoId: v.id("githubRepos"), query: v.string() },
  returns: v.array(dataMentionItemValidator),
  handler: async (ctx, args) => {
    const text = args.query.trim();
    if (text.length < SEARCH_MIN_LENGTH) return [];
    const needle = text.toLowerCase();
    const repos = (await gatherAccessibleRepos(ctx.db, ctx.userId, false)).filter(
      (repo) => repo._id !== args.repoId,
    );
    const perRepo = await Promise.all(
      repos.map(async (repo) => {
        const repoLabel = repoDisplayLabel(repo);
        const namesRepo =
          repoLabel.toLowerCase().includes(needle) ||
          repo.name.toLowerCase().includes(needle);
        const items = namesRepo
          ? await repoMentionItems(ctx.db, repo._id, ctx.userId, SEARCH_PER_KIND)
          : await searchRepoItems(ctx.db, repo._id, ctx.userId, text);
        return items.map((item) => ({ ...item, repoLabel }));
      }),
    );
    return perRepo.flat();
  },
});

/**
 * Resolves a stored mention id to its kind, navigation fields and repo. Used
 * by chips that only have the opaque Convex id from `#[Label](id)` (or an
 * older `@`). Any repo the caller can read resolves, so a chip that names
 * another repo's doc or session opens there.
 */
export const getEntity = authQuery({
  args: { id: v.string() },
  returns: v.union(
    v.object({
      ...entityValidator.fields,
      app: v.object({
        name: v.string(),
        logoUrl: v.union(v.string(), v.null()),
      }),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const entity = await readableEntity(ctx.db, args.id, ctx.userId);
    if (!entity) return null;
    const repo = await ctx.db.get(entity.repoId);
    if (!repo) return null;
    return {
      ...entity,
      app: {
        name: repoDisplayLabel(repo),
        logoUrl: await resolveLogoUrl(ctx.storage, repo),
      },
    };
  },
});

/** `getEntity` for `userId`; `inRepo` limits it to one repo's entities. */
export async function readableEntity(
  db: QueryCtx["db"],
  id: string,
  userId: Id<"users">,
  inRepo?: Id<"githubRepos">,
): Promise<EntityResult | null> {
  const entity = await findReadableMention(db, id, userId);
  if (!entity || (inRepo !== undefined && entity.repoId !== inRepo)) return null;
  const repo = await db.get(entity.repoId);
  if (!repo) return null;
  const item = await entityCardItem(db, entity);
  return { ...item, repoId: repo._id, repoPath: repoBasePath(repo) };
}

async function entityCardItem(
  db: QueryCtx["db"],
  entity: MentionEntity,
): Promise<DataMentionItem> {
  switch (entity.kind) {
    case "document": {
      const doc = entity.row;
      const description = docDescriptionPreview(doc);
      return {
        kind: "document",
        id: doc._id,
        label: doc.title,
        badge: DATA_MENTION_BADGE.document,
        content: doc.content,
        ...(description !== undefined ? { description } : {}),
        ...(doc.numId !== undefined ? { numId: doc.numId } : {}),
      };
    }
    case "session": {
      const session = entity.row;
      return {
        kind: "session",
        id: session._id,
        label: session.title,
        badge: DATA_MENTION_BADGE.session,
        ...(session.numId !== undefined ? { numId: session.numId } : {}),
        ...(await cardMeta(db, session, session.createdBy ?? session.userId)),
      };
    }
    case "project": {
      const project = entity.row;
      const description = project.description?.trim();
      return {
        kind: "project",
        id: project._id,
        label: project.title,
        badge: DATA_MENTION_BADGE.project,
        ...(description ? { description: previewOneLine(description) } : {}),
        ...(project.numId !== undefined ? { numId: project.numId } : {}),
        ...(await cardMeta(db, project, project.userId)),
      };
    }
    case "quickTask": {
      const session = entity.row;
      const description = session.description?.trim();
      return {
        kind: "quickTask",
        id: session._id,
        label: session.title,
        badge: DATA_MENTION_BADGE.quickTask,
        ...(description ? { description: previewOneLine(description) } : {}),
        ...(session.numId !== undefined ? { numId: session.numId } : {}),
        ...(session.projectId !== undefined ? { projectId: session.projectId } : {}),
        ...(session.prUrl !== undefined ? { prUrl: session.prUrl } : {}),
        ...(await cardMeta(db, session, session.createdBy ?? session.userId)),
      };
    }
  }
}

type EntitySection = "sessions" | "quick-tasks" | "projects" | "docs";

function findByNumId(
  db: QueryCtx["db"],
  section: EntitySection,
  repoId: Id<"githubRepos">,
  numId: number,
) {
  switch (section) {
    case "sessions":
      return db
        .query("sessions")
        .withIndex("by_repo_and_numId", (q) =>
          q.eq("repoId", repoId).eq("numId", numId),
        )
        .first();
    case "quick-tasks":
      return db
        .query("sessions")
        .withIndex("by_repo_and_legacy_task_number", (q) =>
          q.eq("repoId", repoId).eq("legacyTaskNumber", numId),
        )
        .first();
    case "projects":
      return db
        .query("projects")
        .withIndex("by_repo_and_numId", (q) =>
          q.eq("repoId", repoId).eq("numId", numId),
        )
        .first();
    case "docs":
      return db
        .query("docs")
        .withIndex("by_repo_and_numId", (q) =>
          q.eq("repoId", repoId).eq("numId", numId),
        )
        .first();
  }
}

/**
 * Resolves an Eva link (`/owner/name[/app]/<section>/<numId>`) to the repo and
 * entity id the mention hover card reads. Null when the repo or entity does not
 * exist or the caller cannot read the repo; `getEntity` applies the per-entity
 * visibility rules after this.
 */
export const getEntityByPath = authQuery({
  args: {
    owner: v.string(),
    name: v.string(),
    appName: v.optional(v.string()),
    section: v.union(
      v.literal("sessions"),
      v.literal("quick-tasks"),
      v.literal("projects"),
      v.literal("docs"),
    ),
    numId: v.number(),
  },
  returns: v.union(
    v.object({ repoId: v.id("githubRepos"), entityId: v.string() }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const repo = await findRepoByPath(ctx.db, args);
    if (!repo || !(await hasRepoAccess(ctx.db, repo._id, ctx.userId))) {
      return null;
    }
    const row = await findByNumId(ctx.db, args.section, repo._id, args.numId);
    if (!row) return null;
    if (("computerId" in row || "aveThreadOf" in row) && isPrivateToSomeoneElse(row, ctx.userId)) return null;
    return { repoId: repo._id, entityId: row._id };
  },
});

export type { DataMentionKind };
export { DATA_MENTION_KINDS, DATA_MENTION_BADGE };
