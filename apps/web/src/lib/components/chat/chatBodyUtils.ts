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

export interface ChatRepo {
  id: Id<"githubRepos">;
  basePath: string;
}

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

export interface ChatHeldFollowUp {
  id: string;
  content: string;
  userId?: Id<"users">;
}

export { collectQuestionSteps, isSandboxLifecycleAlert, visibleChatMessages } from "@eva/shared";

export function chatNeedsOtherUserDirectory(
  messages: ReadonlyArray<ChatUserAttribution>,
  currentUserId: string | undefined,
): boolean {
  return otherUserIdsInChat(messages, currentUserId).length > 0;
}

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

export function turnErrorTitle(args: {
  errorType: ChatBodyMessage["errorType"];
  turnModel: string | undefined;
  messageModel: string | undefined;
}): string | null {
  return sharedTurnErrorTitle({ ...args, providerLabel: getProviderLabel });
}

export function readableSendError(message: string): string {
  return readableErrorMessage(message, "Something went wrong");
}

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
