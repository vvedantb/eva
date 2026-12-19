import type { Id } from "@eva/backend";
import type { PreviewAnnotation } from "@eva/shared/previewAnnotationDisplay";
import { previewCommentRoute } from "@eva/shared/previewComments";
import type { SandboxTurnExpectation } from "@/lib/components/chat/sandboxChatTurn";

export type SentAnnotation = PreviewAnnotation & { snapshot?: Id<"_storage"> };

export type AnnotationSubmit = (
  display: string,
  full: string,
  annotation: SentAnnotation,
  attachments?: Id<"_storage">[],
) => Promise<void>;

export interface PreviewAnnotationTarget {
  submit: AnnotationSubmit;
  chatId: Id<"sessionChats"> | undefined;
  repoId: Id<"githubRepos">;
  isExecuting: boolean;
}

type AnnotationSubmitPort = (
  display: string,
  full: string,
  annotation: SentAnnotation,
  attachments: Id<"_storage">[] | undefined,
  expected: SandboxTurnExpectation,
) => Promise<void | null>;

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
