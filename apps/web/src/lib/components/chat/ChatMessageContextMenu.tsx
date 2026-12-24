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
  Button,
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
import type { MessageReactionControl } from "@eva/shared/messageReactionMutations";
import {
  MESSAGE_REACTION_KEYS,
  MESSAGE_REACTIONS,
} from "@eva/shared/messageReactions";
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
  movesFocus?: boolean;
}

interface ChatMessageRating {
  sentiment: FeedbackSentiment | undefined;
  comment: string | undefined;
  onRate: RateHandler;
}

interface ChatMessageContextMenuProps {
  content: string;
  extraItems?: ChatMessageActionItem[];
  rating?: ChatMessageRating;
  reactions?: MessageReactionControl;
  meta?: ReactNode;
  menuButton?: "floating" | "inChild";
  children: ReactElement;
}

type MenuVariant = "context" | "dropdown";

interface MessageMenu {
  items: ChatMessageActionItem[];
  rating: ChatMessageRating | undefined;
  reactions: MessageReactionControl | undefined;
  meta: ReactNode;
  rate: (sentiment: FeedbackSentiment) => void;
  queueUntilMenuCloses: (run: () => void) => void;
  runQueued: (event: Event) => void;
  anchorAt: (rect: DOMRect) => void;
}

const NO_ITEMS: ChatMessageActionItem[] = [];

const MessageMenuContext = createContext<MessageMenu | null>(null);

const MENU_BUTTON_CLASS =
  "size-6 rounded-control text-muted-foreground opacity-0 transition-opacity hover:bg-surface-secondary hover:text-foreground focus-visible:opacity-100 group-hover/message:opacity-100 group-focus-within/message:opacity-100 data-[state=open]:opacity-100 pointer-coarse:hidden";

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
  extraItems = NO_ITEMS,
  rating,
  reactions,
  meta,
  menuButton = "floating",
  children,
}: ChatMessageContextMenuProps) {
  const anchorRect = useRef(new DOMRect());
  const anchor = useRef({ getBoundingClientRect: () => anchorRect.current });
  const queued = useRef<(() => void) | null>(null);
  const draft = useRatingDraft({
    onRate: rating?.onRate,
    sentiment: rating?.sentiment,
    comment: rating?.comment,
  });
  const trimmed = content.trim();
  if (!trimmed && extraItems.length === 0 && !rating && !reactions) {
    return children;
  }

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
    reactions,
    meta,
    rate: draft.onThumb,
    queueUntilMenuCloses: (run) => {
      queued.current = run;
    },
    runQueued: (event) => {
      const run = queued.current;
      if (run === null) return;
      queued.current = null;
      event.preventDefault();
      run();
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
              {menuButton === "floating" ? (
                <div className="absolute top-0 right-1 z-2 -translate-y-1/2">
                  <ChatMessageMenuButton className="bg-card smooth-shadow-ring" />
                </div>
              ) : null}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent
            className="w-56"
            onCloseAutoFocus={menu.runQueued}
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
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label={MESSAGE_MENU_BUTTON_LABEL}
          className={cn(MENU_BUTTON_CLASS, className)}
          onPointerDownCapture={anchorAtButton}
          onKeyDownCapture={anchorAtButton}
        >
          <IconDots className="size-3.5" aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="end"
        className="w-56"
        onCloseAutoFocus={menu.runQueued}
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
  const { items, rating, reactions, meta } = menu;
  return (
    <>
      {reactions ? (
        <div className="flex items-center justify-between">
          {MESSAGE_REACTION_KEYS.map((key) => {
            const { emoji, label } = MESSAGE_REACTIONS[key];
            const mine = reactions.groups.some(
              (group) => group.key === key && group.mine,
            );
            return (
              <Item
                key={key}
                role="menuitemcheckbox"
                aria-checked={mine}
                aria-label={label}
                className={cn("p-0", mine && "bg-accent-soft")}
                onSelect={() => reactions.onToggle(key)}
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="flex px-2 py-1.5 text-base leading-none">
                      {emoji}
                    </span>
                  </TooltipTrigger>
                  <TooltipContent>{label}</TooltipContent>
                </Tooltip>
              </Item>
            );
          })}
        </div>
      ) : null}
      {reactions && (rating || items.length > 0) ? <Separator /> : null}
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
                onSelect={() => menu.queueUntilMenuCloses(() => menu.rate(sentiment))}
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
          className={item.key === "delete" ? "text-destructive" : undefined}
          onSelect={() => {
            if (item.movesFocus) menu.queueUntilMenuCloses(item.onClick);
            else item.onClick();
          }}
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
