import dayjs from "./utils/dayjs";

export type ArchivableKind = "task" | "project";

function countedNoun(kind: ArchivableKind, count: number): string {
  return count === 1 ? kind : `${count} ${kind}s`;
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

const VERBS = {
  task: { act: "delete", done: "deleted", undo: "restore" },
  project: { act: "delete", done: "deleted", undo: "restore" },
} as const satisfies Record<ArchivableKind, Record<string, string>>;

export function archiveCopy(kind: ArchivableKind, count = 1) {
  const plural = count === 1 ? kind : `${kind}s`;
  const verb = VERBS[kind];
  const subject = capitalise(countedNoun(kind, count));
  return {
    label: capitalise(verb.act),
    state: capitalise(verb.done),
    confirmTitle: `${capitalise(verb.act)} ${countedNoun(kind, count)}?`,
    archived: `${subject} ${verb.done}`,
    archiveFailed: `Couldn't ${verb.act} ${plural}`,
    unarchiveFailed: `Couldn't ${verb.undo} ${plural}`,
    readOnly: `This ${kind} is ${verb.done} and read-only`,
    restore: capitalise(verb.undo),
  };
}

/**
 * What Restore brings back of a deleted chat's files. Undefined when Eva kept
 * and deleted none: the chat never got a container, or works on a computer.
 */
export function deletedChatFilesLine(session: {
  controlsComputer?: boolean;
  archive?: { sandboxDeleteAfter?: number; sandboxDeletedAt?: number };
}): string | undefined {
  if (session.controlsComputer === true) return undefined;
  const { sandboxDeleteAfter, sandboxDeletedAt } = session.archive ?? {};
  if (sandboxDeleteAfter !== undefined) return `Files kept until ${dayjs(sandboxDeleteAfter).format("D MMM, HH:mm")}`;
  return sandboxDeletedAt === undefined ? undefined : "Files deleted. Pushed work is on the branch.";
}
