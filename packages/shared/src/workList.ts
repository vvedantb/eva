import { projectActivityAt, projectListLeadingMark, type ProjectListStatus } from "./projectView";
import {
  projectSandboxDisplayStatus,
  sandboxDisplayStatus,
  type SandboxDisplayStatus,
  type SandboxStatus,
} from "./sandboxStatus";
import { sessionActivityAt, sortAppsForSidebar, type AppSortOrder, type SessionSortOrder } from "./sessionList";

const WORK_SECTIONS = ["needs_you", "unread", "active", "projects", "sessions"] as const;
/**
 * The sections of the Work list (web sidebar, phone) when grouped by status,
 * in display order. The first three mix projects and sessions; work whose
 * sandbox is asleep splits into Projects and Sessions, which always show
 * because their headings hold the Board and Timeline buttons.
 */
export type WorkSection = (typeof WORK_SECTIONS)[number];

export const WORK_SECTION_LABELS: Record<WorkSection, string> = {
  needs_you: "Needs you",
  unread: "Unread",
  active: "Active",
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

type WorkState = Exclude<WorkSection, "active"> | "working" | "awake";

function workState(item: AnyWorkItem, sandboxHidden: boolean, unreadOf: UnreadOf): WorkState {
  const mark = workItemMark(item);
  if (mark === "awaiting_answer") return "needs_you";
  if (mark === "running") return "working";
  if (unreadOf({ _id: item._id, hasUnread: workItemUnread(item) })) return "unread";
  const sandbox = workItemSandbox(item);
  if (!sandboxHidden && (sandbox === "active" || sandbox === "starting")) return "awake";
  return item.kind === "project" ? "projects" : "sessions";
}

/**
 * The Work list grouped by status: each row once (a linked-in session shows
 * under the first app that lists it), in the first section that fits. Active
 * holds the rows where Eva runs a turn, then the rows whose sandbox is only
 * on. With the sandbox hidden (Simple view), those stay with the sleeping
 * rows, since the user cannot see or change the sandbox there. Needs you,
 * Unread and Active are left out when empty.
 */
export function workSections<Item extends AnyWorkItem>(
  items: readonly Item[],
  { order, sandboxHidden, unreadOf }: { order: SessionSortOrder; sandboxHidden: boolean; unreadOf: UnreadOf },
): Array<{ key: WorkSection; label: string; rows: Item[] }> {
  const byState = new Map<WorkState, Item[]>();
  const seen = new Set<string>();
  for (const item of sortWorkItems(items, order)) {
    if (seen.has(item._id)) continue;
    seen.add(item._id);
    const state = workState(item, sandboxHidden, unreadOf);
    byState.set(state, [...(byState.get(state) ?? []), item]);
  }
  const rowsIn = (state: WorkState) => byState.get(state) ?? [];
  return WORK_SECTIONS.flatMap((key) => {
    const rows = key === "active" ? [...rowsIn("working"), ...rowsIn("awake")] : rowsIn(key);
    if (rows.length === 0 && key !== "projects" && key !== "sessions") return [];
    return [{ key, label: WORK_SECTION_LABELS[key], rows }];
  });
}

/** The Work list grouped by app, apps sorted by `appOrder`: each app's projects, then its sessions. */
export function workAppGroups<Item extends AnyWorkItem, R extends { _id: string; _creationTime: number }>(
  repos: readonly R[],
  items: readonly Item[],
  { appOrder, order }: { appOrder: AppSortOrder; order: SessionSortOrder },
): Array<{ repo: R; projects: Item[]; sessions: Item[] }> {
  const latestByAppId = new Map<string, number>();
  for (const item of items) {
    latestByAppId.set(item.repo._id, Math.max(latestByAppId.get(item.repo._id) ?? 0, workItemActivityAt(item)));
  }
  const sorted = sortWorkItems(items, order);
  return sortAppsForSidebar([...repos], appOrder, latestByAppId).map((repo) => {
    const own = sorted.filter((item) => item.repo._id === repo._id);
    return {
      repo,
      projects: own.filter((item) => item.kind === "project"),
      sessions: own.filter((item) => item.kind === "session"),
    };
  });
}
