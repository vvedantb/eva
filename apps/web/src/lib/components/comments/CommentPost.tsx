import type { ReactNode } from "react";
import { IconLink, IconMessages } from "@tabler/icons-react";
import { UserAvatar, cn } from "@vvedantb/ui";
import { IconEva } from "@vvedantb/ui/brand";
import { compactRelativeTime } from "@eva/shared/dates";
import { messageMenuLabel } from "@eva/shared/messageMenu";
import type { AccentColor } from "@eva/shared/themeTokens";
import {
  ChatMessageContextMenu,
  ChatMessageMenuButton,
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
  card = false,
  className,
  children,
}: {
  commentId?: string;
  author: CommentAuthor;
  at: number;
  status?: string;
  content: string;
  menuItems: ChatMessageActionItem[];
  card?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <ChatMessageContextMenu
      menuButton="inChild"
      content={content}
      extraItems={menuItems}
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
            {status ? `${status} · ` : null}
            {compactRelativeTime(at)}
          </span>
          <ChatMessageMenuButton className="-my-1 size-5" />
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
}: {
  onReply?: () => void;
  linkHref?: string;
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
  return items;
}
