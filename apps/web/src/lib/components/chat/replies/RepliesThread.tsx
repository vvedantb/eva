// oxlint-disable-next-line no-restricted-imports -- Escape returns to the list: a window key listener, an external event source.
import { useEffect } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { replyThreadLinkHref } from "@eva/shared/messageLink";
import { ThreadView } from "@/lib/components/comments/ThreadView";
import { messageLinkUrl } from "@/lib/components/chat/messageLink";
import { ThreadFollowButton } from "@/lib/components/chat/replies/ThreadFollowButton";
import { ReplyMentionInputProvider } from "@/lib/components/chat/replies/ReplyComposer";
import { renderCommentMentionInput } from "@/lib/components/tasks/_components/CommentMentionInput";
import type { ChatParentId } from "@/lib/components/chat/chatBodyUtils";

/**
 * The Replies pane's open thread: `ThreadView` with Follow, stepping through
 * the chat's threads in transcript order. Escape returns to the list.
 */
export function RepliesThread({
  rootId,
  chatParentId,
  repoId,
  active,
  onOpen,
  onBack,
}: {
  rootId: string;
  chatParentId: ChatParentId;
  repoId: Id<"githubRepos">;
  active: boolean;
  onOpen: (rootId: string) => void;
  onBack: () => void;
}) {
  const roots = useQuery(api.messages.listThreadRoots, { parentId: chatParentId });
  const index = roots ? roots.findIndex((id) => id === rootId) : -1;
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) onBack();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [active, onBack]);
  return (
    <ReplyMentionInputProvider input={renderCommentMentionInput}>
      <ThreadView
        rootId={rootId}
        repoId={repoId}
        active={active}
        hrefs={{
          messageHref: messageLinkUrl(rootId),
          threadHref: replyThreadLinkHref(window.location.href, rootId),
        }}
        previous={roots && index > 0 ? (roots[index - 1] ?? null) : null}
        next={roots && index !== -1 ? (roots[index + 1] ?? null) : null}
        onStep={onOpen}
        onBack={onBack}
        actions={<ThreadFollowButton rootId={rootId} />}
      />
    </ReplyMentionInputProvider>
  );
}
