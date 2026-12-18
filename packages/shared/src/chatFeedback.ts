import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { chatSourceLabel } from "./chatSourceLabel";

export type ChatFeedbackRow = FunctionReturnType<
  typeof api.feedback.listForChat
>[number];
export type FeedbackSentiment = ChatFeedbackRow["sentiment"];

export function groupChatFeedback(
  rows: readonly ChatFeedbackRow[],
  viewerId: string | undefined,
): {
  mineByMessageId: Map<string, ChatFeedbackRow>;
  mineByRecapId: Map<string, ChatFeedbackRow>;
  agentReports: ChatFeedbackRow[];
} {
  const mineByMessageId = new Map<string, ChatFeedbackRow>();
  const mineByRecapId = new Map<string, ChatFeedbackRow>();
  const agentReports: ChatFeedbackRow[] = [];
  for (const row of rows) {
    if (row.author !== "user") {
      agentReports.push(row);
      continue;
    }
    if (row.userId !== viewerId) continue;
    if (row.messageId) mineByMessageId.set(row.messageId, row);
    if (row.recapId) mineByRecapId.set(row.recapId, row);
  }
  return { mineByMessageId, mineByRecapId, agentReports };
}

export type FeedbackListRow = FunctionReturnType<typeof api.feedback.list>[number];

export function feedbackRepoKey(row: FeedbackListRow): string | null {
  const { source } = row;
  if (source.kind === "external") return source.repoFullName ?? null;
  return `${source.owner}/${source.repo}`;
}

export function feedbackFromLabel(row: FeedbackListRow): string {
  if (row.author === "user") return row.userName ?? "A user";
  if (row.source.kind === "external") return `${row.userName ?? "A user"}'s agent`;
  return `Eva, in ${row.userName ?? "a user"}'s chat`;
}

export function feedbackSourceLabel(source: FeedbackListRow["source"]): string {
  if (source.kind !== "external") return `${source.owner}/${source.repo} · ${chatSourceLabel(source)}`;
  return [source.repoFullName, "Outside Eva", source.client].filter(Boolean).join(" · ");
}
