import {
  useRef,
  useState,
  type ReactNode,
  type Ref,
  type RefObject,
} from "react";
import { useShortcut } from "@/lib/hotkeys/useShortcut";
import { ShortcutKbd } from "@/lib/components/ui/Kbd";
import { AnimatePresence, m } from "motion/react";
import {
  Command,
  CommandEmpty,
  CommandList,
  tokenTransition,
  springTransition,
  Popover,
  PopoverAnchor,
  PopoverContent,
  usePromptInputController,
  ListEnter,
} from "@vvedantb/ui";
import { IconBookmark, IconChevronDown } from "@tabler/icons-react";
import type { Id } from "@eva/backend";
import type { MentionTextareaHandle } from "@/lib/components/chat/MentionTextarea";
import { ComposerStashItem } from "@/lib/components/chat/_components/ComposerStashItem";
import { useComposerStash } from "@/lib/components/chat/_components/useComposerStash";

export function ComposerStash({
  repoId,
  mentionRef,
  panels,
  bar,
  children,
}: {
  repoId: Id<"githubRepos">;
  mentionRef: RefObject<MentionTextareaHandle | null>;
  panels: ReactNode;
  bar: (stashButton: ReactNode) => ReactNode;
  children: ReactNode;
}) {
  const { textInput, attachments } = usePromptInputController();
  const { entries, stash, restore, removeEntry } = useComposerStash({
    repoId,
    mentionRef,
  });

  const [open, setOpen] = useState(false);
  const [pulseKey, setPulseKey] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const tabRef = useRef<HTMLButtonElement>(null);
  const commandRef = useRef<HTMLDivElement>(null);

  useShortcut(
    "stashDraft",
    (event) => {
      event.preventDefault();
      if (!open && !rootRef.current?.contains(document.activeElement)) return;

      const isEmpty =
        textInput.value.trim().length === 0 && attachments.files.length === 0;
      if (isEmpty) {
        setOpen((prev) => !prev);
        return;
      }

      void stash().then((ok) => {
        if (ok) setPulseKey((key) => key + 1);
      });
    },
    { requireReset: true },
  );

  const newestId = entries[0]?._id;

  const stashButton =
    entries.length > 0 ? (
      <AnimatePresence>
        <m.div
          key="composer-stash-trigger"
          className="inline-flex"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={tokenTransition.fast}
        >
          <button
            ref={tabRef}
            type="button"
            aria-expanded={open}
            aria-label={`Prompt stash, ${entries.length} saved`}
            title="Prompt stash"
            className="motion-press inline-flex h-7 shrink-0 items-center gap-1.5 rounded-md bg-transparent px-2 text-xs font-normal text-muted-foreground hover:bg-surface-secondary hover:text-foreground active:scale-[0.98]"
            onPointerDown={(event) => event.preventDefault()}
            onClick={() => setOpen((prev) => !prev)}
          >
            <IconBookmark aria-hidden className="size-3.5" />
            <span className="max-sm:hidden">Stash</span>
            <m.span
              key={pulseKey}
              initial={{ opacity: 0, y: 2 }}
              animate={{ opacity: 1, y: 0 }}
              transition={springTransition}
              className="font-medium tabular-nums"
            >
              {entries.length}
            </m.span>
          </button>
        </m.div>
      </AnimatePresence>
    ) : null;

  return (
    <Popover open={open} onOpenChange={setOpen} modal={false}>
      <ComposerDock ref={rootRef} panels={panels} bar={bar(stashButton)}>
        <PopoverAnchor asChild>
          <div>{children}</div>
        </PopoverAnchor>
      </ComposerDock>
      <PopoverContent
        side="top"
        align="center"
        sideOffset={0}
        className="w-[calc(var(--radix-popover-trigger-width)-1.5rem)] max-w-none rounded-b-none p-0"
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          commandRef.current?.focus();
        }}
        onCloseAutoFocus={(event) => {
          event.preventDefault();
        }}
        onEscapeKeyDown={() => mentionRef.current?.focus()}
        onInteractOutside={(event) => {
          if (
            event.target instanceof Node &&
            tabRef.current?.contains(event.target)
          ) {
            event.preventDefault();
          }
        }}
      >
        <button
          type="button"
          aria-label="Close stash"
          className="flex h-8 w-full items-center gap-2 px-3 text-xs text-muted-foreground hover:text-foreground"
          onPointerDown={(event) => event.preventDefault()}
          onClick={() => {
            setOpen(false);
            mentionRef.current?.focus();
          }}
        >
          <IconBookmark aria-hidden className="size-3.5" />
          <span>Stash</span>
          <span className="ml-auto font-medium tabular-nums">
            {entries.length}
          </span>
          <IconChevronDown aria-hidden className="size-3.5" />
        </button>
        <Command
          ref={commandRef}
          shouldFilter={false}
          defaultValue={newestId}
          className="border-0 outline-hidden"
          tabIndex={-1}
        >
          <CommandList className="max-h-72 p-1">
            <CommandEmpty className="px-3 py-6 text-center text-sm text-muted-foreground">
              Nothing stashed. Press <ShortcutKbd id="stashDraft" /> with a
              draft to stash it.
            </CommandEmpty>
            {entries.map((entry, index) => (
              <ListEnter key={entry._id} index={index} fast>
                <ComposerStashItem
                  entry={entry}
                  onSelect={() => {
                    void restore(entry).then((ok) => {
                      if (ok) setOpen(false);
                    });
                  }}
                  onDelete={() => {
                    void removeEntry(entry._id);
                  }}
                />
              </ListEnter>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}

export function ComposerDock({
  ref,
  panels,
  bar,
  children,
}: {
  ref?: Ref<HTMLDivElement>;
  panels: ReactNode;
  bar: ReactNode;
  children: ReactNode;
}) {
  return (
    <div ref={ref} className="flex flex-col">
      <div className="mx-auto w-[calc(100%-1.5rem)]">{panels}</div>
      {children}
      {bar}
    </div>
  );
}
