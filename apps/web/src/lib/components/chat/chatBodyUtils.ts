import { getAIModelProvider, type Doc, type Id } from "@eva/backend";
import { getProviderLabel } from "@vvedantb/ui";
import type { ActivityStep } from "@vvedantb/ui";
import { parseActivitySteps } from "@eva/shared/parseActivitySteps";
import {
  collectQuestionSteps,
  otherUserIdsInChat,
  readableErrorMessage,
  stripReviewCommentBlocks,
  turnErrorTitle as sharedTurnErrorTitle,
  type ChatUserAttribution,
} from "@eva/shared";
import { tokenizedToEditable } from "@/lib/components/mentions";

export { buildPrecedingUserTurns } from "@eva/shared";
export { findStreamingTargetMessage } from "@eva/shared";
export { isChatTurnExecuting } from "@eva/shared";
export {
  BUBBLE_CHAT_NAME,
  findBubbleGroups,
  firstNameByUserId,
  firstNameFromUser,
  isOtherUserChatMessage,
  otherUserIdsInChat,
  type BubbleChat,
} from "@eva/shared";

/**
 * The codebase a chat belongs to. Manager Ave has none, so it passes nothing:
 * skill slash items, the prompt stash and repo mentions all switch off.
 */
export interface ChatRepo {
  id: Id<"githubRepos">;
  basePath: string;
}

/** The id a chat's messages hang off: a session chat, or a pre-chat session. */
export type ChatParentId = Id<"sessionChats"> | Id<"sessions">;

export type ChatBodyMessage = Omit<Doc<"messages">, "_id" | "parentId"> & {
  _id: string;
  media?: { url: string | null; contentType: string | null }[];
  attachmentUrls?: (string | null)[];
  attachments?: {
    url: string | null;
    contentType: string | null;
  }[];
  annotationSnapshotUrl?: string;
};

/**
 * User turns that switched provider: a stamped row whose provider differs from
 * the previous stamped row's. Unstamped legacy turns (sent before model was
 * recorded) are skipped entirely rather than treated as an unknown provider —
 * otherwise the first stamped turn of every old conversation looks like a
 * handoff. System alerts (the "Handed off from X to Y" rows) are skipped too.
 */
export function findHandoffBoundaryIds(
  messages: ReadonlyArray<{
    _id: string;
    isSystemAlert?: boolean;
    model?: ChatBodyMessage["model"];
    role: ChatBodyMessage["role"];
  }>,
): Set<string> {
  const boundaries = new Set<string>();
  let previousProvider: string | undefined;

  for (const message of messages) {
    if (message.isSystemAlert) continue;
    if (message.role !== "user" || message.model === undefined) continue;
    const provider = getAIModelProvider(message.model);
    if (previousProvider !== undefined && previousProvider !== provider) {
      boundaries.add(message._id);
    }
    previousProvider = provider;
  }
  return boundaries;
}

export type ChatBodyQueuedMessage = Doc<"queuedMessages">;

/**
 * A follow-up the server already holds for the next turn, so it cannot be
 * edited, removed or reordered (Manager Ave). Shown in the same queue panel.
 */
export interface ChatHeldFollowUp {
  id: string;
  content: string;
  userId?: Id<"users">;
}

export { collectQuestionSteps, isSandboxLifecycleAlert, visibleChatMessages } from "@eva/shared";

/** True when the transcript has a teammate bubble that needs a display name. */
export function chatNeedsOtherUserDirectory(
  messages: ReadonlyArray<ChatUserAttribution>,
  currentUserId: string | undefined,
): boolean {
  return otherUserIdsInChat(messages, currentUserId).length > 0;
}

/** Streaming and question-record flags for an assistant row. */
export function getAssistantTurnState(message: ChatBodyMessage): {
  isStreamingPlaceholder: boolean;
  questionSteps: ActivityStep[];
} {
  const isStreamingPlaceholder =
    message.role === "assistant" &&
    !message.content &&
    message.finishedAt === undefined;
  const steps =
    !isStreamingPlaceholder &&
    message.role === "assistant" &&
    message.activityLog
      ? (parseActivitySteps(message.activityLog) ?? [])
      : [];
  return {
    isStreamingPlaceholder,
    questionSteps: collectQuestionSteps(steps),
  };
}

export { stripErrorPrefix } from "@eva/shared";

/** `@eva/shared`'s `turnErrorTitle`, naming providers as the web kit does. */
export function turnErrorTitle(args: {
  errorType: ChatBodyMessage["errorType"];
  turnModel: string | undefined;
  messageModel: string | undefined;
}): string | null {
  return sharedTurnErrorTitle({ ...args, providerLabel: getProviderLabel });
}

/** The failure a send threw, as the user should read it (`readableErrorMessage`). */
export function readableSendError(message: string): string {
  return readableErrorMessage(message, "Something went wrong");
}

/** Previously sent user messages as editable display text, newest-first. */
export function buildMessageHistory(
  messages: ReadonlyArray<
    Pick<ChatBodyMessage, "role" | "isSystemAlert" | "content">
  >,
): string[] {
  return messages
    .flatMap((m) => {
      if (m.role !== "user" || m.isSystemAlert || !m.content) return [];
      return [
        tokenizedToEditable(stripReviewCommentBlocks(m.content).text)
          .displayText,
      ];
    })
    .reverse();
}

/** Index of the latest user message for ChatLastTurn viewport pinning. */
export function findLastUserMessageIndex(messages: ChatBodyMessage[]): number {
  for (let i = messages.length - 1; i >= 0; i--) {
    const message = messages[i];
    if (message && message.role === "user" && !message.isSystemAlert) {
      return i;
    }
  }
  return -1;
}

export { TRANSCRIPT_TURN_WINDOW, findTurnWindowStart } from "./turnWindow";
