import { sandboxDisplayStatus, type SandboxDisplayStatus, type SandboxStatus } from "./sandboxStatus";

/**
 * The sections of the Sessions and Projects lists (web sidebar, phone) when
 * grouped by status, in display order. A row sits in the first that fits, in
 * this order: Eva waits for its answer, Eva runs a turn, it has news you have
 * not read, its sandbox is on (or waking), else its sandbox is off (asleep,
 * going to sleep, or a failed wake, which keeps its red dot). Unread shows
 * above Working: finished work waits on you, a running turn does not.
 */
export const LIST_SECTIONS = ["needs_you", "unread", "working", "awake", "asleep"] as const;
export type ListSection = (typeof LIST_SECTIONS)[number];

export const LIST_SECTION_LABELS: Record<ListSection, string> = {
  needs_you: "Needs you",
  unread: "Unread",
  working: "Working",
  awake: "Awake",
  asleep: "Asleep",
};

export function listSection(row: {
  awaitingAnswer: boolean;
  working: boolean;
  unread: boolean;
  sandbox: SandboxDisplayStatus;
}): ListSection {
  if (row.awaitingAnswer) return "needs_you";
  if (row.working) return "working";
  if (row.unread) return "unread";
  return row.sandbox === "active" || row.sandbox === "starting" ? "awake" : "asleep";
}

/**
 * Whether a row counts as unread for its section. Lists beside the open chat
 * (web sidebar) pin the open chat's state from when it opened, so opening it
 * does not move its row; the phone list is hidden then and uses `liveUnread`.
 */
export type UnreadOf = (row: { _id: string; hasUnread: boolean }) => boolean;

export const liveUnread: UnreadOf = (row) => row.hasUnread;

/** A session row's section (`listSection`). */
export function sessionListSection(
  session: {
    isAwaitingAnswer?: boolean;
    isExecuting?: boolean;
    status: SandboxStatus;
    sandboxError?: string;
  },
  unread: boolean,
): ListSection {
  return listSection({
    awaitingAnswer: session.isAwaitingAnswer === true,
    working: session.isExecuting === true,
    unread,
    sandbox: sandboxDisplayStatus(session),
  });
}

/** One drawn section: no label for the merged Awake and Asleep rows of `sectionRows`. */
export type ListSectionGroup<T> = {
  key: ListSection | "rest";
  label: string | undefined;
  rows: T[];
};

/**
 * `rows` (already sorted) split into their sections, in `LIST_SECTIONS`
 * order, empty ones left out. With the sandbox hidden (Simple view's sandbox
 * controls part), Awake and Asleep merge into one unlabelled section, since
 * the user cannot see or change the sandbox there.
 */
export function sectionRows<T>(
  rows: readonly T[],
  sectionOf: (row: T) => ListSection,
  sandboxHidden: boolean,
): Array<ListSectionGroup<T>> {
  const keys = [...LIST_SECTIONS, "rest"] as const;
  const byKey = new Map<ListSection | "rest", T[]>(keys.map((key) => [key, []]));
  for (const row of rows) {
    const section = sectionOf(row);
    const key = sandboxHidden && (section === "awake" || section === "asleep") ? "rest" : section;
    byKey.get(key)?.push(row);
  }
  return keys.flatMap((key) => {
    const sectionRowsOf = byKey.get(key) ?? [];
    if (sectionRowsOf.length === 0) return [];
    return [{ key, label: key === "rest" ? undefined : LIST_SECTION_LABELS[key], rows: sectionRowsOf }];
  });
}
