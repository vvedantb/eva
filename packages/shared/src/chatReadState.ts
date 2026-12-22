import { api } from "@eva/backend";
import { useMutation, useQuery } from "convex/react";
import type { FunctionArgs, FunctionReturnType } from "convex/server";
import { useEffect, useState } from "react";
import { groupChatFeedback, type FeedbackSentiment } from "./chatFeedback";
import dayjs from "./utils/dayjs";
import { isOtherUserChatMessage, type ChatUserAttribution } from "./teammateMessages";

const VISIT_HEARTBEAT_MS = 5 * 60 * 1000;

export type ChatReadParentId = FunctionArgs<typeof api.chatReads.markRead>["parentId"];

export function useChatReadState({
  parentId,
  active,
}: {
  parentId: ChatReadParentId | undefined;
  active: boolean;
}): { newSinceAt: number | undefined } {
  const isActive = active && parentId !== undefined;
  const read = useQuery(api.chatReads.isUnread, isActive && parentId !== undefined ? { parentId } : "skip");
  const markRead = useMutation(api.chatReads.markRead);
  const touchVisit = useMutation(api.chatReads.touchVisit);

  const [captured, setCaptured] = useState<{ parentId: ChatReadParentId; anchor: number | undefined } | null>(null);
  if (!isActive) {
    if (captured !== null) setCaptured(null);
  } else if (read !== undefined && (captured === null || captured.parentId !== parentId)) {
    setCaptured({ parentId, anchor: read.hasUnread ? (read.lastReadAt ?? 0) : undefined });
  }

  const hasUnread = read?.hasUnread;
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (!isActive || parentId === undefined) return;
    void markRead({ parentId, opened: true });
    const timer = setInterval(() => touchVisit({ parentId }).catch(() => undefined), VISIT_HEARTBEAT_MS);
    return () => {
      clearInterval(timer);
      touchVisit({ parentId }).catch(() => undefined);
    };
  }, [parentId, isActive, markRead, touchVisit]);
  useEffect(() => {
    if (!isActive || parentId === undefined || hasUnread !== true) return;
    void markRead({ parentId });
  }, [parentId, isActive, hasUnread, markRead]);
  /* eslint-enable no-effect/no-event-handler */

  return { newSinceAt: captured !== null && captured.parentId === parentId ? captured.anchor : undefined };
}

export type ThreadReadState = FunctionReturnType<typeof api.threads.readState>;

/** `evaUnread`: an Eva answer outside the thread's replies (a preview comment's) is unread, so mark it read too. */
export function useThreadReadState({
  rootId,
  active,
  evaUnread = false,
}: {
  rootId: string;
  active: boolean;
  evaUnread?: boolean;
}): { state: ThreadReadState | undefined; newSinceAt: number | undefined } {
  const state = useQuery(api.threads.readState, { rootId });
  const markRead = useMutation(api.threads.markRead);

  const [captured, setCaptured] = useState<{ rootId: string; anchor: number | undefined } | null>(null);
  if (!active) {
    if (captured !== null) setCaptured(null);
  } else if (state !== undefined && (captured === null || captured.rootId !== rootId)) {
    setCaptured({ rootId, anchor: state !== null && state.unread > 0 ? (state.lastReadAt ?? 0) : undefined });
  }

  const hasUnread = (state?.unread ?? 0) > 0 || evaUnread;
  const loaded = state !== undefined;
  /* eslint-disable no-effect/no-event-handler */
  useEffect(() => {
    if (!active || !loaded) return;
    void markRead({ rootId });
  }, [rootId, active, loaded, hasUnread, markRead]);
  /* eslint-enable no-effect/no-event-handler */

  return { state, newSinceAt: captured !== null && captured.rootId === rootId ? captured.anchor : undefined };
}

export function findNewMessageIds<TId extends string>(
  messages: ReadonlyArray<{ _id: TId; timestamp: number; finishedAt?: number } & ChatUserAttribution>,
  newSinceAt: number | undefined,
  currentUserId: string | undefined,
): TId[] {
  if (newSinceAt === undefined) return [];
  return messages
    .filter(
      (message) =>
        !message.isSystemAlert &&
        (message.finishedAt ?? message.timestamp) > newSinceAt &&
        (message.role === "assistant" || isOtherUserChatMessage(message, currentUserId)),
    )
    .map((message) => message._id);
}

export function useChatRecap({
  parentId,
  active,
  messages,
  currentUserId,
}: {
  parentId: ChatReadParentId | undefined;
  active: boolean;
  messages: ReadonlyArray<{ timestamp: number } & ChatUserAttribution>;
  currentUserId: string | undefined;
}): {
  recap: {
    kind: "away" | "full";
    since: number;
    text: string | undefined;
    rating: { sentiment: FeedbackSentiment; comment: string | undefined } | undefined;
  } | null;
  dismiss: () => void;
  rate: (sentiment: FeedbackSentiment | null, comment?: string) => Promise<null>;
} {
  const row = useQuery(api.chatRecaps.forChat, active && parentId !== undefined ? { parentId } : "skip");
  const dismissRecap = useMutation(api.chatRecaps.dismiss);
  const rateRecap = useMutation(api.feedback.rateRecap);
  const feedbackRows = useQuery(api.feedback.listForChat, active && parentId !== undefined ? { parentId } : "skip");
  const answered =
    row != null &&
    messages.some(
      (message) =>
        message.role === "user" && message.timestamp > row.createdAt && !isOtherUserChatMessage(message, currentUserId),
    );
  const mine = row ? groupChatFeedback(feedbackRows ?? [], currentUserId).mineByRecapId.get(row._id) : undefined;
  const recap =
    row == null || answered
      ? null
      : {
          kind: row.kind,
          since: row.since,
          text: row.text,
          rating: mine ? { sentiment: mine.sentiment, comment: mine.comment } : undefined,
        };
  const dismiss = () => {
    if (row) void dismissRecap({ recapId: row._id });
  };
  const rate = async (sentiment: FeedbackSentiment | null, comment?: string): Promise<null> => {
    if (row) await rateRecap({ recapId: row._id, sentiment, ...(comment !== undefined ? { comment } : {}) });
    return null;
  };
  return { recap, dismiss, rate };
}

export function recapTitle(kind: "away" | "full", since: number): string {
  return kind === "away" ? `Since you left ${dayjs(since).fromNow()}` : "Recap";
}
