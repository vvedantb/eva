import { projectActivityAt, projectListLeadingMark, type ProjectListStatus } from "./projectView";
import {
  projectSandboxDisplayStatus,
  sandboxDisplayStatus,
  type SandboxDisplayStatus,
  type SandboxStatus,
} from "./sandboxStatus";
import { sessionActivityAt, sortAppsForSidebar, type AppSortOrder, type SessionSortOrder } from "./sessionList";

const WORK_SECTIONS = ["needs_you", "unread", "working", "awake", "todo", "projects", "sessions"] as const;
/**
 * The sections of the Work list (web sidebar, phone) when grouped by status,
 * in display order. The first four mix projects and sessions; To Do holds
 * the viewer's personal sessions that have not started; work whose
 * sandbox is asleep splits into Projects and Sessions, which always show.
 */
export type WorkSection = (typeof WORK_SECTIONS)[number];

export const WORK_SECTION_LABELS: Record<WorkSection, string> = {
  needs_you: "Needs you",
  unread: "Unread",
  working: "Working",
  awake: "Awake",
  todo: "To Do",
  projects: "Projects",
  sessions: "Sessions",
};

interface SessionFields {
  _creationTime: number;
  updatedAt?: number;
  isAwaitingAnswer?: boolean;
  isExecuting?: boolean;
  status: SandboxStatus;
  sandboxError?: string;
  hasUnread: boolean;
  workStatus?: string;
}

interface ProjectFields {
  _creationTime: number;
  updatedAt?: number;
  lastPersonMessageAt?: number;
  lastTurnFinishedAt?: number;
  isAwaitingAnswer: boolean;
  sandboxStatus?: SandboxStatus;
  hasUnread: boolean;
}

type ProjectMarks = Pick<ProjectListStatus, "running" | "asksYou">;

/** One row of the Work list, with the app it is listed under. */
export type WorkItem<S, P, M, R> =
  | { kind: "session"; _id: string; session: S; repo: R }
  | { kind: "project"; _id: string; project: P; status: M | undefined; repo: R };

type AnyWorkItem = WorkItem<SessionFields, ProjectFields, ProjectMarks, { _id: string }>;

/**
 * Whether a row counts as unread for its section. Lists beside the open chat
 * (web sidebar) pin the open chat's state from when it opened, so opening it
 * does not move its row; the phone list is hidden then and uses `liveUnread`.
 */
export type UnreadOf = (row: { _id: string; hasUnread: boolean }) => boolean;

export const liveUnread: UnreadOf = (row) => row.hasUnread;

export function workItemUnread(item: AnyWorkItem): boolean {
  return item.kind === "session" ? item.session.hasUnread : item.project.hasUnread;
}

export function workItemActivityAt(item: AnyWorkItem): number {
  return item.kind === "session" ? sessionActivityAt(item.session) : projectActivityAt(item.project);
}

export function workItemSandbox(item: AnyWorkItem): SandboxDisplayStatus {
  return item.kind === "session" ? sandboxDisplayStatus(item.session) : projectSandboxDisplayStatus(item.project);
}

/** Eva's question (or a teammate's open ask to the viewer) first, then Eva's turn. */
export function workItemMark(item: AnyWorkItem): "awaiting_answer" | "running" | undefined {
  if (item.kind === "project") return projectListLeadingMark(item.project, item.status);
  if (item.session.isAwaitingAnswer === true) return "awaiting_answer";
  return item.session.isExecuting === true ? "running" : undefined;
}

function sortWorkItems<Item extends AnyWorkItem>(items: readonly Item[], order: SessionSortOrder): Item[] {
  const sortedAt = (item: Item) =>
    order === "updated_at"
      ? workItemActivityAt(item)
      : item.kind === "session"
        ? item.session._creationTime
        : item.project._creationTime;
  return [...items].sort((a, b) => sortedAt(b) - sortedAt(a));
}

function workSection(item: AnyWorkItem, unreadOf: UnreadOf): WorkSection {
  const mark = workItemMark(item);
  if (mark === "awaiting_answer") return "needs_you";
  if (mark === "running") return "working";
  if (unreadOf({ _id: item._id, hasUnread: workItemUnread(item) })) return "unread";
  const sandbox = workItemSandbox(item);
  if (sandbox === "active" || sandbox === "starting") return "awake";
  if (item.kind === "session" && item.session.workStatus === "todo") return "todo";
  return item.kind === "project" ? "projects" : "sessions";
}

/**
 * The Work list grouped by status: each row once (a linked-in session shows
 * under the first app that lists it), in the first section that fits. Working
 * holds the rows where Eva runs a turn, Awake the rows whose sandbox is only
 * on. Only Projects and Sessions show when empty.
 */
export function workSections<Item extends AnyWorkItem>(
  items: readonly Item[],
  { order, unreadOf }: { order: SessionSortOrder; unreadOf: UnreadOf },
): Array<{ key: WorkSection; label: string; rows: Item[] }> {
  const bySection = new Map<WorkSection, Item[]>();
  const seen = new Set<string>();
  for (const item of sortWorkItems(items, order)) {
    if (seen.has(item._id)) continue;
    seen.add(item._id);
    const section = workSection(item, unreadOf);
    bySection.set(section, [...(bySection.get(section) ?? []), item]);
  }
  return WORK_SECTIONS.flatMap((key) => {
    const rows = bySection.get(key) ?? [];
    if (rows.length === 0 && key !== "projects" && key !== "sessions") return [];
    return [{ key, label: WORK_SECTION_LABELS[key], rows }];
  });
}

/**
 * The Work list grouped by app, apps sorted by `appOrder`: each app's projects, then its
 * sessions. A computer is no app: it shows only while it has sessions.
 */
export function workAppGroups<
  Item extends AnyWorkItem,
  R extends { _id: string; _creationTime: number; computerId?: string },
>(
  repos: readonly R[],
  items: readonly Item[],
  { appOrder, order }: { appOrder: AppSortOrder; order: SessionSortOrder },
): Array<{ repo: R; projects: Item[]; sessions: Item[] }> {
  const latestByAppId = new Map<string, number>();
  for (const item of items) {
    latestByAppId.set(item.repo._id, Math.max(latestByAppId.get(item.repo._id) ?? 0, workItemActivityAt(item)));
  }
  const sorted = sortWorkItems(items, order);
  const listed = repos.filter(({ _id, computerId }) => computerId === undefined || latestByAppId.has(_id));
  return sortAppsForSidebar(listed, appOrder, latestByAppId).map((repo) => {
    const own = sorted.filter((item) => item.repo._id === repo._id);
    return {
      repo,
      projects: own.filter((item) => item.kind === "project"),
      sessions: own.filter((item) => item.kind === "session"),
    };
  });
}
