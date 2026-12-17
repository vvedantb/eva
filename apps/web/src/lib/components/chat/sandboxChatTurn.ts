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

/**
 * A session chat, or one not created yet: a quick task's session is made on
 * its first need (`sessions.ensureOwned`), so its chat id may still be ahead.
 */
export type SessionChatSource =
  | Id<"sessionChats">
  | (() => Promise<Id<"sessionChats">>);

/**
 * Runs `run` on the chat. A known id runs at once (no extra tick), so the
 * optimistic updates of a session send still apply together.
 */
export function withSessionChat<T>(
  chat: SessionChatSource,
  run: (chatId: Id<"sessionChats">) => Promise<T>,
): Promise<T> {
  return typeof chat === "string" ? run(chat) : chat().then(run);
}

/** `chats.send`, with the chat and the sender's time zone bound by the ports. */
export type SandboxTurnSendArgs = Omit<
  FunctionArgs<typeof api.chats.send>,
  "target" | "timeZone"
>;

/**
 * How the client expects a send to land. The server alone decides; this only
 * picks the optimistic paint: "start" shows the user bubble and opens the
 * turn at once, "queue" waits for the queue row, "post" (a message for
 * teammates only, `expectedChatMessageRoute`) shows the user bubble alone.
 */
export type SandboxTurnExpectation = "queue" | "start" | "post";

/** One chat's mutations, with the chat already bound. */
export interface SandboxTurnPorts {
  send: (
    args: SandboxTurnSendArgs,
    expected: SandboxTurnExpectation,
  ) => Promise<null>;
  postError: (content: string) => Promise<null>;
}

/** The composer settings a turn runs on. */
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

/**
 * Sends one turn through `chats.send`; the server starts or queues it.
 * `expected` only picks the optimistic paint. Rejects when the server
 * rejects, so a caller can tell a delivered send from a failed one.
 */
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

/**
 * Sends a preview annotation into the chat as display text + rich agent
 * prompt (see `annotationSender` for who it is for).
 */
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

/**
 * The client's copy of the chat's wake rule surface for a message
 * `authorId` sends, for the optimistic paint only. It reads the stored facts
 * the server reads (`existingChatSurface`): the chat's pinned question and
 * posters. Eva's first turn is read from the loaded rows.
 */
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

/**
 * The ids and keys one sandbox chat is addressed by; all undefined for a
 * task's or project's chat before its session exists (nothing to read yet).
 */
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
