import type { Id } from "@eva/backend";
import type { PreviewAnnotation } from "@eva/shared/previewAnnotationDisplay";
import { previewCommentRoute } from "@eva/shared/previewComments";
import type { SandboxTurnExpectation } from "@/lib/components/chat/sandboxChatTurn";

/** What a preview comment is sent with: where it points, plus its uploaded screenshot. */
export type SentAnnotation = PreviewAnnotation & { snapshot?: Id<"_storage"> };

/**
 * Preview select-element → chat: compact display text, rich agent prompt,
 * where it points (stored on the row for the preview comments drawer), and
 * the files attached on the comment card, already uploaded.
 */
export type AnnotationSubmit = (
  display: string,
  full: string,
  annotation: SentAnnotation,
  attachments?: Id<"_storage">[],
) => Promise<void>;

/**
 * One chat's preview annotation wiring: how to send one, the chat whose
 * annotations the preview comments drawer lists, and the repo whose
 * teammates the card's `@` picker offers. `chatId` is undefined for a quick
 * task's or project's chat before its session exists.
 */
export interface PreviewAnnotationTarget {
  submit: AnnotationSubmit;
  chatId: Id<"sessionChats"> | undefined;
  repoId: Id<"githubRepos">;
  /** The chat has a turn in flight. */
  isExecuting: boolean;
}

type AnnotationSubmitPort = (
  display: string,
  full: string,
  annotation: SentAnnotation,
  attachments: Id<"_storage">[] | undefined,
  expected: SandboxTurnExpectation,
) => Promise<void | null>;

/**
 * The one send rule every sandbox chat (session, quick task, project) uses
 * for a preview annotation; each surface only supplies its own mutations. The
 * server routes it (`previewCommentRoute`): a comment that does not mention
 * Eva posts quietly for the team; one that does starts a turn, or queues
 * behind a running one. `expected` only picks the optimistic paint. A failure
 * lands in the chat as an assistant error row.
 */
export function annotationSender({
  isExecuting,
  send,
  postError,
}: {
  isExecuting: boolean;
  send: AnnotationSubmitPort;
  postError: (content: string) => Promise<void | null>;
}): AnnotationSubmit {
  return async (display, full, annotation, attachments) => {
    const expected: SandboxTurnExpectation =
      previewCommentRoute(display) === "quiet"
        ? "post"
        : isExecuting
          ? "queue"
          : "start";
    await send(display, full, annotation, attachments, expected).catch(async (error) => {
      const message =
        error instanceof Error ? error.message : "Failed to send annotation";
      await postError(`Error: ${message}`);
    });
  };
}
