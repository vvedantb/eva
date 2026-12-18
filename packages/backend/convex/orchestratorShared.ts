import { v } from "convex/values";
import type { Id } from "./_generated/dataModel";

export const orchestratorNotifyChildValidator = v.union(
  v.object({
    kind: v.literal("session"),
    sessionId: v.id("sessions"),
    chatId: v.optional(v.id("sessionChats")),
  }),
  v.object({ kind: v.literal("task"), taskId: v.id("agentTasks") }),
  v.object({ kind: v.literal("project"), projectId: v.id("projects") }),
);

export type OrchestratorNotifyChild =
  | {
      kind: "session";
      sessionId: Id<"sessions">;
      chatId?: Id<"sessionChats">;
    }
  | { kind: "task"; taskId: Id<"agentTasks"> }
  | { kind: "project"; projectId: Id<"projects"> };

export const REPLY_TAIL_CHARS = 500;

export const DRAIN_IDLE_STATUS = "completed";

function replyTail(content: string): string {
  const trimmed = content.trim();
  return trimmed.length > REPLY_TAIL_CHARS
    ? trimmed.slice(-REPLY_TAIL_CHARS)
    : trimmed;
}

function alertHead(content: string): string {
  const trimmed = content.trim();
  return trimmed.length > REPLY_TAIL_CHARS
    ? `${trimmed.slice(0, REPLY_TAIL_CHARS)}…`
    : trimmed;
}

export type ChildLastAgentRow = {
  content: string;
  isSystemAlert?: boolean;
  errorDetail?: string;
};

export function decideChildOutcome(
  lastAgentRow: ChildLastAgentRow | undefined,
  reportedStatus: string,
): { status: string; tail: string | undefined } {
  if (!lastAgentRow) return { status: reportedStatus, tail: undefined };
  if (lastAgentRow.isSystemAlert === true) {
    const detail = lastAgentRow.errorDetail?.trim();
    return {
      status:
        reportedStatus === DRAIN_IDLE_STATUS ? "interrupted" : reportedStatus,
      tail: alertHead(
        detail ? `${lastAgentRow.content}: ${detail}` : lastAgentRow.content,
      ),
    };
  }
  return { status: reportedStatus, tail: replyTail(lastAgentRow.content) };
}
