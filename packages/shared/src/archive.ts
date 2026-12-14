export type ArchivableKind = "task" | "project";

function countedNoun(kind: ArchivableKind, count: number): string {
  return count === 1 ? kind : `${count} ${kind}s`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const VERBS = {
  task: { act: "delete", done: "deleted", undo: "restore", undone: "restored" },
  project: { act: "delete", done: "deleted", undo: "restore", undone: "restored" },
} as const satisfies Record<ArchivableKind, Record<string, string>>;

/**
 * Menu, confirm, toast and page-state copy for archiving `count` tasks or
 * projects. For both, archive is delete: it hides them, and Undo brings them
 * back. A session's archive means finished; its words live with the session
 * actions.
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
