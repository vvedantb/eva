export type ArchivableKind = "task" | "project";

export const ARCHIVE_LIST_MODES = ["active", "archived"] as const;
export type ArchiveListMode = (typeof ARCHIVE_LIST_MODES)[number];

export const ARCHIVE_LIST_MODE_LABELS: Record<ArchiveListMode, string> = {
  active: "Active",
  archived: "Archived",
};

export function isArchiveListMode(value: string): value is ArchiveListMode {
  return value === "active" || value === "archived";
}

/** The menu labels. */
export const ARCHIVE_LABEL = "Archive";
export const UNARCHIVE_LABEL = "Unarchive";

function countedNoun(kind: ArchivableKind, count: number): string {
  return count === 1 ? kind : `${count} ${kind}s`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const VERBS = {
  task: { act: "delete", done: "deleted", undo: "restore", undone: "restored" },
  project: { act: "archive", done: "archived", undo: "unarchive", undone: "unarchived" },
} as const satisfies Record<ArchivableKind, Record<string, string>>;

/**
 * Menu, confirm, toast and page-state copy for archiving `count` tasks or
 * projects. For a task, archive is delete: it hides the task, and Undo brings
 * it back. A project keeps Archive. A session's archive means finished; its
 * words live with the session actions.
 */
export function archiveCopy(kind: ArchivableKind, count = 1) {
  const plural = count === 1 ? kind : `${kind}s`;
  const verb = VERBS[kind];
  const subject = capitalise(countedNoun(kind, count));
  return {
    label: capitalise(verb.act),
    state: capitalise(verb.done),
    confirmTitle: `${capitalise(verb.act)} ${countedNoun(kind, count)}?`,
    archived: `${subject} ${verb.done}`,
    unarchived: `${subject} ${verb.undone}`,
    archiveFailed: `Couldn't ${verb.act} ${plural}`,
    unarchiveFailed: `Couldn't ${verb.undo} ${plural}`,
    readOnly: `This ${kind} is ${verb.done} and read-only`,
  };
}
