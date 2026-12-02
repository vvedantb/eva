import { EmojiPicker } from "frimousse";
import { cn, fieldFocusClass } from "@vvedantb/ui";

/** The full emoji grid. Its own chunk: frimousse loads when a picker opens. */
export function EmojiPickerPanel({
  search,
  onSearchChange,
  onChoose,
}: {
  search: string;
  onSearchChange: (value: string) => void;
  onChoose: (emoji: string) => void;
}) {
  return (
    <EmojiPicker.Root
      onEmojiSelect={({ emoji }) => onChoose(emoji)}
      className="isolate flex h-75 w-72 flex-col bg-popover/95 text-popover-foreground backdrop-blur-md"
    >
      <EmojiPicker.Search
        value={search}
        onChange={(event) => onSearchChange(event.target.value)}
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
              // design-check-ignore-next-line — frimousse's Emoji slot spreads its own button props; Button would add control padding
              <button className="flex size-8 items-center justify-center rounded-md text-lg transition-colors data-active:bg-surface-secondary" {...props}>
                {emoji.emoji}
              </button>
            ),
          }}
        />
      </EmojiPicker.Viewport>
    </EmojiPicker.Root>
  );
}
