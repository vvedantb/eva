import { useState, type ReactNode } from "react";
import { useMutation } from "convex/react";
import { ConfirmDialog } from "@vvedantb/ui";
import { api } from "@eva/backend";
import {
  PREVIEW_COMMENT_KEPT_TEXT,
  PREVIEW_COMMENTS_COPY,
} from "@eva/shared/previewComments";
import { catchMutationError, mutationError } from "@/lib/utils/mutationToast";
import type { PreviewComment } from "./PreviewCommentCard";

const TOAST_ID = "preview-comment-delete";

type DeleteState =
  | { kind: "idle" }
  | { kind: "confirming" | "deleting"; id: PreviewComment["id"] };

/**
 * Delete for a list or thread of comments. The surface renders `deleteDialog`
 * itself, so the dialog outlives a card that Eva picks up while it is open,
 * and the person still hears that it was too late.
 */
export function useDeletePreviewComment(): {
  requestDelete: (id: PreviewComment["id"]) => void;
  deleteDialog: ReactNode;
} {
  const remove = useMutation(api.previewComments.remove);
  const [state, setState] = useState<DeleteState>({ kind: "idle" });

  const confirm = async (id: PreviewComment["id"]) => {
    setState({ kind: "deleting", id });
    const removal = await catchMutationError(
      remove({ id }),
      PREVIEW_COMMENTS_COPY.deleteFailed,
      TOAST_ID,
    ).catch(() => null);
    if (removal !== null && removal !== "deleted") {
      mutationError(PREVIEW_COMMENT_KEPT_TEXT[removal], TOAST_ID);
    }
    setState({ kind: "idle" });
  };

  return {
    requestDelete: (id) => setState({ kind: "confirming", id }),
    deleteDialog: (
      <ConfirmDialog
        size="md"
        open={state.kind !== "idle"}
        onOpenChange={(open) => {
          if (!open) setState({ kind: "idle" });
        }}
        title={PREVIEW_COMMENTS_COPY.deleteTitle}
        confirmLabel={PREVIEW_COMMENTS_COPY.delete}
        variant="destructive"
        pending={state.kind === "deleting"}
        onConfirm={() => {
          if (state.kind === "confirming") void confirm(state.id);
        }}
      />
    ),
  };
}
