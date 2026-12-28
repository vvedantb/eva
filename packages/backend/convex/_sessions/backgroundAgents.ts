import { getConvexSize } from "convex/values";
import type { Doc } from "../_generated/dataModel";
import type { DatabaseReader, DatabaseWriter } from "../_generated/server";
import { TURN_BACKSTOP_MS } from "@eva/shared/agentTurnLimits";
import type { BackgroundAgentEntry } from "../_validators/tableFields";

export const BACKGROUND_AGENT_QUEUE_BLOCK_MS = TURN_BACKSTOP_MS;

export const MAX_SETTLED_BACKGROUND_AGENTS = 50;

const STALE_STATUS = "stale";

const SUPERSEDED_STATUS = "superseded";

export function mergeBackgroundAgents(
  existing: BackgroundAgentEntry[] | undefined,
  patches: BackgroundAgentEntry[],
): BackgroundAgentEntry[] {
  const byToolUseId = new Map<string, BackgroundAgentEntry>();
  for (const entry of existing ?? []) {
    byToolUseId.set(entry.toolUseId, entry);
  }
  for (const patch of patches) {
    const previous = byToolUseId.get(patch.toolUseId);
    const isLateReport =
      previous?.settledAt !== undefined && patch.settledAt === undefined;
    byToolUseId.set(patch.toolUseId, {
      ...previous,
      ...patch,
      ...(isLateReport ? { status: previous.status } : {}),
    });
  }
  for (const patch of patches) {
    const taskId = patch.taskId;
    if (
      taskId === undefined ||
      patch.status !== "running" ||
      patch.settledAt !== undefined
    ) {
      continue;
    }
    for (const [toolUseId, entry] of byToolUseId) {
      if (
        toolUseId !== patch.toolUseId &&
        entry.taskId === taskId &&
        entry.status === "running" &&
        entry.settledAt === undefined
      ) {
        byToolUseId.set(toolUseId, {
          ...entry,
          status: SUPERSEDED_STATUS,
          settledAt: patch.startedAt,
        });
      }
    }
  }
  return pruneSettledBackgroundAgents([...byToolUseId.values()]);
}

export function pruneSettledBackgroundAgents(
  entries: BackgroundAgentEntry[],
): BackgroundAgentEntry[] {
  const settled = entries.filter((entry) => entry.settledAt !== undefined);
  if (settled.length <= MAX_SETTLED_BACKGROUND_AGENTS) return entries;
  const kept = new Set(
    settled
      .toSorted((a, b) => (b.settledAt ?? 0) - (a.settledAt ?? 0))
      .slice(0, MAX_SETTLED_BACKGROUND_AGENTS),
  );
  return entries.filter(
    (entry) => entry.settledAt === undefined || kept.has(entry),
  );
}

export function runningBackgroundAgents(
  entries: BackgroundAgentEntry[] | undefined,
  now: number,
): BackgroundAgentEntry[] {
  return (entries ?? []).filter(
    (entry) =>
      entry.settledAt === undefined &&
      entry.status === "running" &&
      now - entry.startedAt < BACKGROUND_AGENT_QUEUE_BLOCK_MS,
  );
}

export function backgroundAgentsExpireAt(
  entries: BackgroundAgentEntry[] | undefined,
  now: number,
): number | null {
  const running = runningBackgroundAgents(entries, now);
  if (running.length === 0) {
    return null;
  }
  return Math.max(
    ...running.map(
      (entry) => entry.startedAt + BACKGROUND_AGENT_QUEUE_BLOCK_MS,
    ),
  );
}

export function settleOrphanedBackgroundAgents(
  entries: BackgroundAgentEntry[] | undefined,
  now: number,
): BackgroundAgentEntry[] | null {
  const orphans = (entries ?? []).filter(
    (entry) => entry.settledAt === undefined && entry.status === "running",
  );
  if (orphans.length === 0) {
    return null;
  }
  return pruneSettledBackgroundAgents(
    (entries ?? []).map((entry) =>
      orphans.includes(entry)
        ? { ...entry, status: STALE_STATUS, settledAt: now }
        : entry,
    ),
  );
}

/**
 * A chat is polled even when nothing is pending. Keep small rosters inline,
 * but never make a poll load the history of a busy chat. A busy chat from
 * before this split is upgraded once, at its next claim.
 */
export function largeRoster(agents: BackgroundAgentEntry[]) {
  return getConvexSize(agents) > 1024;
}

export async function chatAgents(db: DatabaseReader, chat: Doc<"sessionChats">) {
  if (!chat.agentRosterId) return chat.backgroundAgents;
  return (await db.get(chat.agentRosterId))?.agents;
}

export async function withChatAgents(db: DatabaseReader, chat: Doc<"sessionChats">) {
  return chat.agentRosterId ? { ...chat, backgroundAgents: await chatAgents(db, chat) } : chat;
}

export async function saveChatAgents(
  db: DatabaseWriter,
  chat: Doc<"sessionChats">,
  agents: BackgroundAgentEntry[],
) {
  if (chat.agentRosterId) {
    await db.patch(chat.agentRosterId, { agents });
  } else if (largeRoster(agents)) {
    const agentRosterId = await db.insert("chatAgentRosters", { agents });
    await db.patch(chat._id, { agentRosterId, backgroundAgents: undefined });
  } else {
    await db.patch(chat._id, { backgroundAgents: agents });
  }
}
