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
import { IconArrowBackUp, IconCopy, IconDots, IconMarkdown } from "@vvedantb/ui/icons";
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
import { ReactionPicker } from "@/lib/components/chat/ReactionPicker";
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
  checked?: boolean;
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
  menuButton?: "floating" | "inChild" | "none";
  children: ReactElement;
}

type MenuVariant = "context" | "dropdown";

interface MessageMenu {
  items: ChatMessageActionItem[];
  reactions: MessageReactionControl | undefined;
  meta: ReactNode;
  queueUntilMenuCloses: (run: () => void) => void;
  runQueued: (event: Event) => void;
  anchorAt: (rect: DOMRect) => void;
}

const NO_ITEMS: ChatMessageActionItem[] = [];

function isRating(item: ChatMessageActionItem): boolean {
  return MESSAGE_RATINGS.some((rating) => rating.action === item.key);
}

const MessageMenuContext = createContext<MessageMenu | null>(null);

const TOOLBAR_CLASS =
  "flex items-center rounded-control opacity-0 transition-opacity focus-within:opacity-100 group-hover/message:opacity-100 group-focus-within/message:opacity-100 has-[[aria-expanded=true]]:opacity-100 pointer-coarse:hidden";

const TOOLBAR_BUTTON_CLASS =
  "size-6 rounded-control text-muted-foreground hover:bg-surface-secondary hover:text-foreground aria-expanded:bg-surface-secondary aria-expanded:text-foreground";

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
  const ratingItems = rating
    ? MESSAGE_RATINGS.map(({ sentiment, action, label }): ChatMessageActionItem => {
        const checked = rating.sentiment === sentiment;
        const Icon = thumbIcon(sentiment, checked);
        return {
          key: action,
          label,
          icon: <Icon />,
          onClick: () => draft.onThumb(sentiment),
          movesFocus: true,
          checked,
        };
      })
    : [];
  const menu: MessageMenu = {
    items: sortMessageMenuActions([...copyItems, ...ratingItems, ...extraItems]),
    reactions,
    meta,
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
                  <ChatMessageToolbar className="bg-card smooth-shadow-ring" />
                </div>
              ) : null}
            </div>
          </ContextMenuTrigger>
          <ContextMenuContent
            className="w-64"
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
 * A message's buttons: rate, react, reply, and the dots for the other actions.
 * They show on hover or focus. Right-click opens the other actions in one menu.
 * Touch screens have no hover, so their long-press menu also has the ratings.
 */
export function ChatMessageToolbar({
  className,
  buttonClassName,
}: {
  className?: string;
  buttonClassName?: string;
}) {
  const menu = use(MessageMenuContext);
  if (!menu) return null;
  const buttonClass = cn(TOOLBAR_BUTTON_CLASS, buttonClassName);
  const reply = menu.items.find((item) => item.key === "quote-reply");
  const ratings = menu.items.filter(isRating);
  const rest = {
    ...menu,
    reactions: undefined,
    items: menu.items.filter((item) => item !== reply && !isRating(item)),
  };
  const anchorAtButton = (event: SyntheticEvent<HTMLElement>) =>
    menu.anchorAt(event.currentTarget.getBoundingClientRect());
  return (
    <div className={cn(TOOLBAR_CLASS, className)}>
      {ratings.map((item) => {
        const label = item.checked ? "Remove rating" : item.label;
        return (
          <Tooltip key={item.key}>
            <TooltipTrigger asChild>
              <Button
                size="icon-sm"
                variant="ghost"
                aria-label={item.label}
                aria-pressed={item.checked}
                className={cn(buttonClass, item.checked && "text-foreground")}
                onPointerDownCapture={anchorAtButton}
                onKeyDownCapture={anchorAtButton}
                onClick={item.onClick}
              >
                <span className="[&>svg]:size-3.5" aria-hidden>
                  {item.icon}
                </span>
              </Button>
            </TooltipTrigger>
            <TooltipContent>{label}</TooltipContent>
          </Tooltip>
        );
      })}
      {menu.reactions ? (
        <ReactionPicker reactions={menu.reactions} buttonClassName={buttonClass} />
      ) : null}
      {reply ? (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={reply.label}
              className={buttonClass}
              onClick={reply.onClick}
            >
              <IconArrowBackUp className="size-3.5" aria-hidden />
            </Button>
          </TooltipTrigger>
          <TooltipContent>{reply.label}</TooltipContent>
        </Tooltip>
      ) : null}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            size="icon-sm"
            variant="ghost"
            aria-label={MESSAGE_MENU_BUTTON_LABEL}
            className={buttonClass}
            onPointerDownCapture={anchorAtButton}
            onKeyDownCapture={anchorAtButton}
          >
            <IconDots className="size-3.5" aria-hidden />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent
          align="end"
          className="w-64"
          onCloseAutoFocus={menu.runQueued}
        >
          <MessageMenuItems variant="dropdown" menu={rest} />
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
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
  const { items, reactions, meta } = menu;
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
                className={cn("flex-1 justify-center p-0", mine && "bg-accent-soft")}
                onSelect={() => reactions.onToggle(key)}
              >
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span className="flex py-1.5 text-2xl leading-none">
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
      {reactions && items.length > 0 ? <Separator /> : null}
      {items.map((item) => (
        <Item
          key={item.key}
          disabled={item.disabled}
          {...(item.checked === undefined
            ? {}
            : { role: "menuitemcheckbox", "aria-checked": item.checked })}
          className={cn(
            item.key === "delete" && "text-destructive",
            isRating(item) && "pointer-fine:hidden",
          )}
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
