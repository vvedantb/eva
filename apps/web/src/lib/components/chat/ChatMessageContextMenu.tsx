import { useRef, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import {
  cn,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
  PopoverAnchor,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { IconCopy, IconMarkdown } from "@tabler/icons-react";
import type { FeedbackSentiment } from "@eva/shared/chatFeedback";
import {
  MESSAGE_RATINGS,
  messageMenuLabel,
  sortMessageMenuActions,
  type MessageMenuActionKey,
} from "@eva/shared/messageMenu";
import { tokenizedToDisplayText } from "@/lib/components/mentions";
import {
  RatingCommentPopover,
  thumbIcon,
  useRatingDraft,
  type RateHandler,
} from "@/lib/components/chat/feedback/ThumbsRating";

export interface ChatMessageActionItem {
  key: MessageMenuActionKey;
  label: string;
  icon: ReactNode;
  onClick: () => void;
  onIntent?: () => void;
  disabled?: boolean;
}

export interface ChatMessageRating {
  sentiment: FeedbackSentiment | undefined;
  comment: string | undefined;
  onRate: RateHandler;
}

interface ChatMessageContextMenuProps {
  content: string;
  extraItems?: ChatMessageActionItem[];
  rating?: ChatMessageRating;
  meta?: ReactNode;
  children: ReactElement;
}

function copyText(value: string) {
  if (value) void navigator.clipboard.writeText(value);
}

function isMenuKey(event: KeyboardEvent<HTMLElement>): boolean {
  return event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
}

/** Opens the menu from the keyboard at the message's top-left corner. */
function openFromKeyboard(event: KeyboardEvent<HTMLElement>) {
  if (!isMenuKey(event)) return;
  if (!(event.target instanceof Node)) return;
  if (!event.currentTarget.contains(event.target)) return;
  event.preventDefault();
  const rect = event.currentTarget.getBoundingClientRect();
  event.currentTarget.dispatchEvent(
    new MouseEvent("contextmenu", {
      bubbles: true,
      cancelable: true,
      clientX: rect.left + 16,
      clientY: rect.top + 16,
    }),
  );
}

/**
 * Right-click menu for chat messages, and the only place for their actions:
 * one row of icon-only thumbs on a finished reply (a pick opens the comment
 * box where the menu was), then the actions in the shared `MESSAGE_MENU_ACTIONS` order, then the
 * time. The context-menu key and Shift+F10 open it on a focused message.
 */
export function ChatMessageContextMenu({
  content,
  extraItems = [],
  rating,
  meta,
  children,
}: ChatMessageContextMenuProps) {
  const anchorRect = useRef(new DOMRect());
  const anchor = useRef({ getBoundingClientRect: () => anchorRect.current });
  const pendingThumb = useRef<FeedbackSentiment | null>(null);
  const draft = useRatingDraft({
    onRate: rating?.onRate,
    sentiment: rating?.sentiment,
    comment: rating?.comment,
  });
  const trimmed = content.trim();
  if (!trimmed && extraItems.length === 0 && !rating) return children;

  const plain = tokenizedToDisplayText(content);
  const copyItems: ChatMessageActionItem[] = trimmed
    ? [
        {
          key: "copy",
          label: messageMenuLabel("copy"),
          icon: <IconCopy />,
          onClick: () => copyText(plain),
        },
        {
          key: "copy-markdown",
          label: messageMenuLabel("copy-markdown"),
          icon: <IconMarkdown />,
          onClick: () => copyText(content),
        },
      ]
    : [];
  const items = sortMessageMenuActions([...copyItems, ...extraItems]);

  return (
    <RatingCommentPopover
      rating={draft}
      anchor={<PopoverAnchor virtualRef={anchor} />}
    >
      <ContextMenu>
        <ContextMenuTrigger
          asChild
          tabIndex={0}
          className="rounded-md outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35"
          onContextMenuCapture={(event) => {
            if (event.target instanceof HTMLImageElement) {
              event.stopPropagation();
              return;
            }
            anchorRect.current = new DOMRect(event.clientX, event.clientY, 0, 0);
          }}
          onKeyDown={openFromKeyboard}
        >
          {children}
        </ContextMenuTrigger>
        <ContextMenuContent
          className="w-56"
          onCloseAutoFocus={(event) => {
            const pending = pendingThumb.current;
            if (pending === null) return;
            pendingThumb.current = null;
            event.preventDefault();
            draft.onThumb(pending);
          }}
        >
          {rating ? (
            <div className="flex items-center gap-0.5">
              {MESSAGE_RATINGS.map(({ sentiment, label }) => {
                const active = rating.sentiment === sentiment;
                const Icon = thumbIcon(sentiment, active);
                return (
                  <ContextMenuItem
                    key={sentiment}
                    role="menuitemcheckbox"
                    aria-checked={active}
                    aria-label={label}
                    className="p-0"
                    onSelect={() => {
                      pendingThumb.current = sentiment;
                    }}
                  >
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="flex px-2 py-1.5">
                          <Icon
                            className={cn(
                              "size-4",
                              active ? "text-foreground" : "text-muted-foreground",
                            )}
                          />
                        </span>
                      </TooltipTrigger>
                      <TooltipContent>{label}</TooltipContent>
                    </Tooltip>
                  </ContextMenuItem>
                );
              })}
            </div>
          ) : null}
          {rating && items.length > 0 ? <ContextMenuSeparator /> : null}
          {items.map((item) => (
            <ContextMenuItem
              key={item.key}
              disabled={item.disabled}
              onSelect={item.onClick}
              onPointerEnter={item.onIntent}
              onFocus={item.onIntent}
            >
              <span className="[&>svg]:size-4">{item.icon}</span>
              {item.label}
            </ContextMenuItem>
          ))}
          {meta ? (
            <>
              <ContextMenuSeparator />
              <ContextMenuLabel className="flex items-center gap-1.5 text-2xs font-normal tabular-nums text-muted-foreground">
                {meta}
              </ContextMenuLabel>
            </>
          ) : null}
        </ContextMenuContent>
      </ContextMenu>
    </RatingCommentPopover>
  );
}
