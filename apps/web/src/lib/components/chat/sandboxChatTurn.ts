import type { FunctionArgs } from "convex/server";
import type {
  AIModel,
  api,
  Doc,
  Id,
  ModelTraitsExecutionArgs,
  ReasoningLevel,
} from "@eva/backend";
import {
  chatStreamingEntityId,
  projectChatStage,
  type ChatSurface,
} from "@eva/shared";
import {
  annotationSender,
  type AnnotationSubmit,
  type SentAnnotation,
} from "@/lib/components/sandbox/annotationSend";
import type { ChatDraftTarget } from "./useChatDraftSeed";
import type { ChatEntityRef } from "./sandboxChatSurface";
import type { SandboxChatBinding } from "./sandboxChatBinding";
import type { TranscriptMessage } from "@/lib/hooks/useChatTranscript";

export type SessionChatSource =
  | Id<"sessionChats">
  | (() => Promise<Id<"sessionChats">>);

export function withSessionChat<T>(
  chat: SessionChatSource,
  run: (chatId: Id<"sessionChats">) => Promise<T>,
): Promise<T> {
  return typeof chat === "string" ? run(chat) : chat().then(run);
}

export type SandboxTurnSendArgs = Omit<
  FunctionArgs<typeof api.chats.send>,
  "target" | "timeZone"
>;

export type SandboxTurnExpectation = "queue" | "start" | "post";

export interface SandboxTurnPorts {
  send: (
    args: SandboxTurnSendArgs,
    expected: SandboxTurnExpectation,
  ) => Promise<null>;
  postError: (content: string) => Promise<null>;
}

export interface SandboxTurnSettings {
  model: AIModel;
  effortLevel: ReasoningLevel | undefined;
  executionTraits: ModelTraitsExecutionArgs;
  providerAccountId: Id<"userProviderAccounts"> | undefined;
}

export interface SandboxTurnInput {
  message: string;
  displayContent?: string;
  annotation?: SentAnnotation;
  attachmentStorageIds?: Id<"_storage">[];
}

export async function sendSandboxTurn(
  ports: SandboxTurnPorts,
  settings: SandboxTurnSettings,
  input: SandboxTurnInput,
  expected: SandboxTurnExpectation,
): Promise<void> {
  const { model, effortLevel, executionTraits, providerAccountId } = settings;
  const reasoningLevel = effortLevel ?? executionTraits.reasoningLevel;
  await ports.send(
    {
      message: input.message,
      displayContent: input.displayContent,
      annotation: input.annotation,
      attachmentStorageIds: input.attachmentStorageIds,
      settings: {
        model,
        ...executionTraits,
        reasoningLevel,
        providerAccountId,
      },
    },
    expected,
  );
}

export function sandboxAnnotationSender(
  ports: SandboxTurnPorts,
  settings: SandboxTurnSettings,
  isExecuting: boolean,
): AnnotationSubmit {
  return annotationSender({
    isExecuting,
    send: (display, full, annotation, attachmentStorageIds, expected) =>
      sendSandboxTurn(
        ports,
        settings,
        {
          message: full,
          displayContent: display,
          annotation,
          attachmentStorageIds,
        },
        expected,
      ),
    postError: ports.postError,
  });
}

export function chatWakeSurface(
  ownerLabel: SandboxChatBinding["ownerLabel"],
  chat: Pick<Doc<"sessionChats">, "pinnedQuestion" | "posterIds"> | null | undefined,
  messages: readonly Pick<TranscriptMessage, "role">[] | undefined,
  authorId: string | undefined,
): ChatSurface {
  if (ownerLabel !== "project") return { kind: "session" };
  return {
    kind: "project",
    stage: projectChatStage({
      pinnedQuestion: chat?.pinnedQuestion,
      evaFirstTurn: messages?.some((row) => row.role === "assistant")
        ? "done"
        : "pending",
      posterIds: chat?.posterIds,
      authorId,
    }),
  };
}

export function sandboxChatKeys(entity: ChatEntityRef | undefined): {
  parentId: Id<"sessionChats"> | undefined;
  streamingEntityId: string | undefined;
  draftTarget: ChatDraftTarget | undefined;
} {
  if (!entity) {
    return {
      parentId: undefined,
      streamingEntityId: undefined,
      draftTarget: undefined,
    };
  }
  return {
    parentId: entity.chatId,
    streamingEntityId: chatStreamingEntityId(entity.chatId),
    draftTarget: {
      kind: "sessionChat",
      sessionId: entity.sessionId,
      chatId: entity.chatId,
    },
  };
}
