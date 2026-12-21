import { useQueryState } from "nuqs";
import {
  PREVIEW_COMMENT_LINK_PARAM,
  THREAD_REPLY_LINK_PARAM,
} from "@eva/shared/messageLink";
import { previewCommentLinkParser, threadReplyLinkParser } from "@/lib/search-params";
import type { PreviewComment } from "@/lib/components/previewComments/PreviewCommentCard";

/** The thread a `?comment=` link names, once the preview shows and the comment exists, and the `?reply=` in it. */
export function useLinkedPreviewComment({
  ready,
  comments,
}: {
  ready: boolean;
  comments: readonly PreviewComment[];
}): { id: string | null; replyId: string | null; clear: () => void } {
  const [linked, setLinked] = useQueryState(
    PREVIEW_COMMENT_LINK_PARAM,
    previewCommentLinkParser,
  );
  const [replyId, setReplyId] = useQueryState(
    THREAD_REPLY_LINK_PARAM,
    threadReplyLinkParser,
  );
  const id =
    ready &&
    linked !== null &&
    comments.some((comment) => comment.kind === "message" && comment.id === linked)
      ? linked
      : null;
  return {
    id,
    replyId: id === null ? null : replyId,
    clear: () => {
      if (linked !== null) void setLinked(null);
      if (replyId !== null) void setReplyId(null);
    },
  };
}
