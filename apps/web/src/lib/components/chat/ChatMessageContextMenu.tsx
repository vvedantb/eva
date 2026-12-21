import {
  createContext,
  use,
  useRef,
  type KeyboardEvent,
  type ReactElement,
  type ReactNode,
  type SyntheticEvent,
} from "react";
import {
  cn,
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
  ContextMenuTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  PopoverAnchor,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { IconCopy, IconDots, IconMarkdown } from "@tabler/icons-react";
import type { FeedbackSentiment } from "@eva/shared/chatFeedback";
import {
  MESSAGE_MENU_BUTTON_LABEL,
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
  /**
   * `floating`: the dots button floats over the message's top-right corner.
   * `inline`: the child places `ChatMessageMenuButton` itself, e.g. in a header.
   */
  button?: "floating" | "inline";
  children: ReactElement;
}

type MenuVariant = "context" | "dropdown";

/** What both the right-click menu and the dots dropdown show. */
interface MessageMenu {
  items: ChatMessageActionItem[];
  rating: ChatMessageRating | undefined;
  meta: ReactNode;
  /** Runs a thumb once the menu has closed, so the comment popover keeps focus. */
  queueThumb: (sentiment: FeedbackSentiment) => void;
  runQueuedThumb: (event: Event) => void;
  anchorAt: (rect: DOMRect) => void;
}

const MessageMenuContext = createContext<MessageMenu | null>(null);

const MENU_BUTTON_CLASS =
  "motion-press flex size-6 items-center justify-center rounded-control text-muted-foreground opacity-0 transition-opacity hover:bg-surface-secondary hover:text-foreground focus-visible:opacity-100 group-hover/message:opacity-100 group-focus-within/message:opacity-100 data-[state=open]:opacity-100 pointer-coarse:hidden";

function copyText(value: string) {
  if (value) void navigator.clipboard.writeText(value);
}

function isMenuKey(event: KeyboardEvent<HTMLElement>): boolean {
  return event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey);
}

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

export function ChatMessageContextMenu({
  content,
  extraItems = [],
  rating,
  meta,
  button = "floating",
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
  const menu: MessageMenu = {
    items: sortMessageMenuActions([...copyItems, ...extraItems]),
    rating,
    meta,
    queueThumb: (sentiment) => {
      pendingThumb.current = sentiment;
    },
    runQueuedThumb: (event) => {
      const pending = pendingThumb.current;
      if (pending === null) return;
      pendingThumb.current = null;
      event.preventDefault();
      draft.onThumb(pending);
    },
    anchorAt: (rect) => {
      anchorRect.current = rect;
    },
  };

  return (
    <MessageMenuContext value={menu}>
      <RatingCommentPopover
        rating={draft}
        anchor={<PopoverAnchor virtualRef={anchor} />}
      >
        <ContextMenu>
          <ContextMenuTrigger
            asChild
            tabIndex={0}
            className="rounded-control outline-hidden focus-visible:ring-2 focus-visible:ring-ring/35"
            onContextMenuCapture={(event) => {
              if (event.target instanceof HTMLImageElement) {
                event.stopPropagation();
                return;
              }
              menu.anchorAt(new DOMRect(event.clientX, event.clientY, 0, 0));
            }}
            onKeyDown={openFromKeyboard}
          >
            <div className="group/message relative">
              {children}
              {button === "floating" ? (
                <div className="absolute top-0 right-1 z-2 -translate-y-1/2">
                  <ChatMessageMenuButton className="bg-card smooth-shadow-ring" />
                </div>
              ) : null}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent
            className="w-56"
            onCloseAutoFocus={menu.runQueuedThumb}
          >
            <MessageMenuItems variant="context" menu={menu} />
          </ContextMenuContent>
        </ContextMenu>
      </RatingCommentPopover>
    </MessageMenuContext>
  );
}

/**
 * The dots button that opens the message's menu as a dropdown. It shows on
 * hover or focus; touch screens open the same menu with a long press.
 */
export function ChatMessageMenuButton({ className }: { className?: string }) {
  const menu = use(MessageMenuContext);
  if (!menu) return null;
  const anchorAtButton = (event: SyntheticEvent<HTMLElement>) =>
    menu.anchorAt(event.currentTarget.getBoundingClientRect());
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={MESSAGE_MENU_BUTTON_LABEL}
          className={cn(MENU_BUTTON_CLASS, className)}
          onPointerDownCapture={anchorAtButton}
          onKeyDownCapture={anchorAtButton}
        >
          <IconDots className="size-3.5" aria-hidden />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
        onCloseAutoFocus={menu.runQueuedThumb}
      >
        <MessageMenuItems variant="dropdown" menu={menu} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MessageMenuItems({
  variant,
  menu,
}: {
  variant: MenuVariant;
  menu: MessageMenu;
}) {
  const Item = variant === "context" ? ContextMenuItem : DropdownMenuItem;
  const Separator =
    variant === "context" ? ContextMenuSeparator : DropdownMenuSeparator;
  const Label = variant === "context" ? ContextMenuLabel : DropdownMenuLabel;
  const { items, rating, meta } = menu;
  return (
    <>
      {rating ? (
        <div className="flex items-center gap-0.5">
          {MESSAGE_RATINGS.map(({ sentiment, label }) => {
            const active = rating.sentiment === sentiment;
            const Icon = thumbIcon(sentiment, active);
            return (
              <Item
                key={sentiment}
                role="menuitemcheckbox"
                aria-checked={active}
                aria-label={label}
                className="p-0"
                onSelect={() => menu.queueThumb(sentiment)}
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
              </Item>
            );
          })}
        </div>
      ) : null}
      {rating && items.length > 0 ? <Separator /> : null}
      {items.map((item) => (
        <Item
          key={item.key}
          disabled={item.disabled}
          onSelect={item.onClick}
          onPointerEnter={item.onIntent}
          onFocus={item.onIntent}
        >
          <span className="[&>svg]:size-4">{item.icon}</span>
          {item.label}
        </Item>
      ))}
      {meta ? (
        <>
          <Separator />
          <Label className="flex items-center gap-1.5 text-2xs font-normal tabular-nums text-muted-foreground">
            {meta}
          </Label>
        </>
      ) : null}
    </>
  );
}
