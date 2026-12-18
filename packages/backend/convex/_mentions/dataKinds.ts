export const DATA_MENTION_KINDS = [
  "document",
  "session",
  "project",
  "quickTask",
] as const;

export type DataMentionKind = (typeof DATA_MENTION_KINDS)[number];

export const DATA_MENTION_BADGE: Record<DataMentionKind, string> = {
  document: "Document",
  session: "Session",
  project: "Project",
  quickTask: "Quick task",
};
