import { useQueryState } from "nuqs";
import { PREVIEW_COMMENT_LINK_PARAM } from "@eva/shared/messageLink";
import { previewCommentLinkParser } from "@/lib/search-params";
import type { PreviewComment } from "@/lib/components/previewComments/PreviewCommentCard";

/** The thread a `?comment=` link names, once the preview shows and the comment exists. */
export function useLinkedPreviewComment({
  ready,
  comments,
}: {
  ready: boolean;
  comments: readonly PreviewComment[];
}): { id: string | null; clear: () => void } {
  const [linked, setLinked] = useQueryState(
    PREVIEW_COMMENT_LINK_PARAM,
    previewCommentLinkParser,
  );
  const id =
    ready &&
    linked !== null &&
    comments.some((comment) => comment.kind === "message" && comment.id === linked)
      ? linked
      : null;
  return {
    id,
    clear: () => {
      if (linked !== null) void setLinked(null);
    },
  };
}
