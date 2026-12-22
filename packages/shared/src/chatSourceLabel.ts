export type ChatSourceKind = "session" | "task" | "project";

export type OwnerLabelKind = ChatSourceKind | "quick_task";

const OWNER_KIND_WORDS: Record<OwnerLabelKind, string> = {
  session: "Session",
  task: "Task",
  quick_task: "Quick task",
  project: "Project",
};

export function ownerLabel(kind: OwnerLabelKind, numId?: number): string {
  const word = OWNER_KIND_WORDS[kind];
  return numId === undefined ? word : `${word} #${numId}`;
}

export interface ChatSourceLabelFields {
  kind: ChatSourceKind;
  numId?: number;
  title: string;
}

/** In a project's views, a session source is one of its tasks: shows it as "Task", else null. */
export function asProjectTaskSource<Source extends { kind: ChatSourceKind }>(
  source: Source | null | undefined,
): (Omit<Source, "kind"> & { kind: "task" }) | null {
  return source?.kind === "session" ? { ...source, kind: "task" } : null;
}

export function chatSourceKindLabel(kind: ChatSourceKind): string {
  return ownerLabel(kind);
}

export function chatSourceShortLabel(source: ChatSourceLabelFields): string {
  return ownerLabel(source.kind, source.numId);
}

export function chatSourceLabel(source: ChatSourceLabelFields): string {
  return `${chatSourceShortLabel(source)} · ${source.title}`;
}
