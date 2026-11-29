import { useState } from "react";
import { QUICK_REACTIONS } from "@eva/shared/taskDetail";
import { useAction } from "convex/react";
import { EmojiPicker } from "frimousse";
import { api } from "@eva/backend";
import {
  cn,
  HoverCard,
  HoverCardContent,
  HoverCardTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
  useIdleCallback,
  fieldFocusClass,
} from "@vvedantb/ui";
import { IconMoodSmile } from "@tabler/icons-react";

const SUGGEST_IDLE_MS = 400;
const SUGGEST_MIN_CHARS = 2;

function useEmojiSuggestions(): {
  search: string;
  setSearch: (value: string) => void;
  suggestions: string[];
} {
  const suggest = useAction(api.emojiSuggestions.suggest);
  const [search, setSearchValue] = useState("");
  const [answered, setAnswered] = useState<{
    query: string;
    emoji: string[];
  } | null>(null);
  const schedule = useIdleCallback(SUGGEST_IDLE_MS, (query: string) => {
    void suggest({ query })
      .then((emoji) => setAnswered({ query, emoji }))
      .catch(() => {});
  });
  const setSearch = (value: string) => {
    setSearchValue(value);
    const query = value.trim();
    if (query.length >= SUGGEST_MIN_CHARS) schedule(query);
  };
  const query = search.trim();
  const suggestions = answered?.query === query ? answered.emoji : [];
  return { search, setSearch, suggestions };
}

function useCommentEmoji(text: string): {
  emoji: string[] | null;
  request: () => void;
} {
  const forComment = useAction(api.emojiSuggestions.forComment);
  const [answered, setAnswered] = useState<{
    text: string;
    emoji: string[];
  } | null>(null);
  const [pendingFor, setPendingFor] = useState<string | null>(null);

  const request = () => {
    if (answered?.text === text || pendingFor === text) return;
    setPendingFor(text);
    void forComment({ text })
      .then((picks) => setAnswered({ text, emoji: picks }))
      .catch(() => setAnswered({ text, emoji: [] }))
      .finally(() => setPendingFor(null));
  };

  if (answered?.text !== text) {
    return { emoji: pendingFor === text ? null : QUICK_REACTIONS, request };
  }
  const padded = [...answered.emoji];
  for (const emoji of QUICK_REACTIONS) {
    if (padded.length >= QUICK_REACTIONS.length) break;
    if (!padded.includes(emoji)) padded.push(emoji);
  }
  return { emoji: padded, request };
}

function EmojiRow({
  emoji,
  label,
  onChoose,
  className,
}: {
  emoji: ReadonlyArray<string>;
  label: string;
  onChoose: (emoji: string) => void;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn("flex items-center gap-0.5 p-1.5", className)}
    >
      {emoji.map((item) => (
        <button
          key={item}
          type="button"
          onClick={() => onChoose(item)}
          aria-label={`React with ${item}`}
          className="flex size-8 items-center justify-center rounded-md text-lg transition-colors hover:bg-surface-secondary"
        >
          {item}
        </button>
      ))}
    </div>
  );
}

interface EmojiReactionPickerProps {
  onSelect: (emoji: string) => void;
  alwaysVisible?: boolean;
  variant?: "pill" | "ghost";
  hoverSuggestFor?: string;
}

/**
 * "Add reaction" trigger + popover. A quick-react row sits above a full
 * frimousse emoji picker (unstyled, virtualized; styled here against our
 * surface tokens). Selecting from either path fires `onSelect` and closes.
 */
export function EmojiReactionPicker({
  onSelect,
  alwaysVisible,
  variant = "pill",
  hoverSuggestFor,
}: EmojiReactionPickerProps) {
  const [open, setOpen] = useState(false);
  const [hoverOpen, setHoverOpen] = useState(false);
  const commentEmoji = useCommentEmoji(hoverSuggestFor ?? "");
  const { search, setSearch, suggestions } = useEmojiSuggestions();
  const rowEmoji = suggestions.length > 0 ? suggestions : QUICK_REACTIONS;

  const handleOpenChange = (next: boolean) => {
    setOpen(next);
    if (!next) setSearch("");
  };

  const choose = (emoji: string) => {
    onSelect(emoji);
    handleOpenChange(false);
    setHoverOpen(false);
  };

  const handleHoverOpenChange = (next: boolean) => {
    setHoverOpen(next);
    if (next) commentEmoji.request();
  };

  const triggerClassName = cn(
    "flex items-center justify-center text-muted-foreground transition-[opacity,background-color,color] hover:text-foreground focus-visible:opacity-100 data-[state=open]:text-foreground data-[state=open]:opacity-100",
    variant === "ghost"
      ? "size-10 rounded-md hover:bg-surface-secondary/60 data-[state=open]:bg-surface-secondary sm:size-7"
      : "h-10 rounded-full bg-surface-secondary/40 px-2 hover:bg-surface-secondary data-[state=open]:bg-surface-secondary sm:h-6",
    !alwaysVisible && "reveal-on-hover",
  );

  const trigger = (
    <PopoverTrigger asChild>
      <button
        type="button"
        aria-label="Add reaction"
        className={triggerClassName}
      >
        <IconMoodSmile className="size-3.5" />
      </button>
    </PopoverTrigger>
  );

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      {hoverSuggestFor === undefined ? (
        trigger
      ) : (
        <HoverCard
          open={hoverOpen && !open}
          onOpenChange={handleHoverOpenChange}
          openDelay={250}
          closeDelay={150}
        >
          <HoverCardTrigger asChild>{trigger}</HoverCardTrigger>
          <HoverCardContent align="end" className="w-fit p-0">
            {commentEmoji.emoji === null ? (
              <div
                aria-label="Jev is picking reactions"
                className="flex items-center gap-0.5 p-1.5"
              >
                {QUICK_REACTIONS.map((emoji) => (
                  <span
                    key={emoji}
                    className="size-8 animate-pulse rounded-md bg-surface-secondary"
                  />
                ))}
              </div>
            ) : (
              <EmojiRow
                emoji={commentEmoji.emoji}
                label="Suggested reactions"
                onChoose={choose}
              />
            )}
          </HoverCardContent>
        </HoverCard>
      )}
      <PopoverContent align="start" className="w-fit overflow-hidden p-0">
        <EmojiRow
          emoji={rowEmoji}
          label={
            suggestions.length > 0 ? "Suggested by Jev" : "Quick reactions"
          }
          onChoose={choose}
          className="border-b border-border"
        />
        <EmojiPicker.Root
          onEmojiSelect={({ emoji }) => choose(emoji)}
          className="isolate flex h-75 w-72 flex-col bg-popover/95 text-popover-foreground backdrop-blur-md"
        >
          <EmojiPicker.Search
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className={cn(
              "z-10 mx-2 mt-2 appearance-none rounded-field border border-border bg-field-background px-2.5 py-2 text-sm",
              fieldFocusClass,
            )}
          />
          <EmojiPicker.Viewport className="relative flex-1 outline-hidden">
            <EmojiPicker.Loading className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              Loading…
            </EmojiPicker.Loading>
            <EmojiPicker.Empty className="absolute inset-0 flex items-center justify-center text-sm text-muted-foreground">
              No emoji found.
            </EmojiPicker.Empty>
            <EmojiPicker.List
              className="select-none pb-1.5"
              components={{
                CategoryHeader: ({ category, ...props }) => (
                  <div
                    className="bg-popover px-3 pb-1.5 pt-3 text-xs font-medium text-muted-foreground"
                    {...props}
                  >
                    {category.label}
                  </div>
                ),
                Row: ({ children, ...props }) => (
                  <div className="scroll-my-1.5 px-1.5" {...props}>
                    {children}
                  </div>
                ),
                Emoji: ({ emoji, ...props }) => (
                  <button
                    className="flex size-8 items-center justify-center rounded-md text-lg transition-colors data-active:bg-surface-secondary"
                    {...props}
                  >
                    {emoji.emoji}
                  </button>
                ),
              }}
            />
          </EmojiPicker.Viewport>
        </EmojiPicker.Root>
      </PopoverContent>
    </Popover>
  );
}
