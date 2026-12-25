import type { ReactNode } from "react";
import { IconLink, IconMessages, IconTrash } from "@tabler/icons-react";
import { Tooltip, TooltipContent, TooltipTrigger, UserAvatar, cn } from "@vvedantb/ui";
import { IconEva } from "@vvedantb/ui/brand";
import { compactRelativeTime } from "@eva/shared/dates";
import type { MessageReactionControl } from "@eva/shared/messageReactionMutations";
import { messageMenuLabel } from "@eva/shared/messageMenu";
import type { PreviewCommentStatus } from "@eva/shared/previewComments";
import type { AccentColor } from "@eva/shared/themeTokens";
import {
  ChatMessageContextMenu,
  ChatMessageToolbar,
  type ChatMessageActionItem,
} from "@/lib/components/chat/ChatMessageContextMenu";
import { copyLink } from "@/lib/utils/copyLink";

export type CommentAuthor =
  | { kind: "eva" }
  | { kind: "person"; name: string; accentColor: AccentColor | undefined };

/** The author of a comment, thread post or thread root, as the backend sends it. */
export function personAuthor(post: {
  author: string;
  authorAccent?: AccentColor;
}): CommentAuthor {
  return { kind: "person", name: post.author, accentColor: post.authorAccent };
}

/**
 * One comment or reply: avatar, name, `status` and time, and the dots menu over `children`,
 * all inside the message context menu. Preview comment cards and threads and
 * the Replies list all render through this, so they cannot drift.
 */
export function CommentPost({
  commentId,
  author,
  at,
  status,
  content,
  menuItems,
  reactions,
  card = false,
  className,
  children,
}: {
  commentId?: string;
  author: CommentAuthor;
  at: number;
  status?: PreviewCommentStatus;
  content: string;
  menuItems: ChatMessageActionItem[];
  reactions?: MessageReactionControl;
  card?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ChatMessageContextMenu
      menuButton="inChild"
      content={content}
      extraItems={menuItems}
      reactions={reactions}
    >
      <div
        data-comment-id={commentId}
        data-message-id={commentId}
        className={cn(
          card && "rounded-surface bg-card p-2.5 smooth-shadow-ring",
          className,
        )}
      >
        <div className="mb-1.5 flex min-w-0 items-center gap-2 text-2xs text-muted-foreground">
          {author.kind === "eva" ? (
            <IconEva title="Eva" size={20} />
          ) : (
            <UserAvatar
              size={20}
              user={{ fullName: author.name, accentColor: author.accentColor }}
            />
          )}
          <span className="min-w-0 truncate font-medium text-foreground">
            {author.kind === "eva" ? "Eva" : author.name}
          </span>
          <span className="ml-auto shrink-0 tabular-nums">
            {status ? (
              <>
                <Tooltip>
                  <TooltipTrigger className="cursor-help rounded-control outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35">
                    {status.label}
                  </TooltipTrigger>
                  <TooltipContent>{status.hint}</TooltipContent>
                </Tooltip>
                {" · "}
              </>
            ) : null}
            {compactRelativeTime(at)}
          </span>
          <ChatMessageToolbar className="-my-1" buttonClassName="size-5" />
        </div>
        {children}
      </div>
    </ChatMessageContextMenu>
  );
}

/** The menu items every comment shares; each one shows only when its input is given. */
export function commentMenuItems({
  onReply,
  linkHref,
  onDelete,
}: {
  onReply?: () => void;
  linkHref?: string;
  onDelete?: () => void;
}): ChatMessageActionItem[] {
  const items: ChatMessageActionItem[] = [];
  if (onReply) {
    items.push({
      key: "reply",
      label: messageMenuLabel("reply"),
      icon: <IconMessages />,
      onClick: onReply,
    });
  }
  if (linkHref) {
    items.push({
      key: "copy-link",
      label: messageMenuLabel("copy-link"),
      icon: <IconLink />,
      onClick: () => copyLink(linkHref),
    });
  }
  if (onDelete) {
    items.push({
      key: "delete",
      label: messageMenuLabel("delete"),
      icon: <IconTrash />,
      onClick: onDelete,
      movesFocus: true,
    });
  }
  return items;
}
