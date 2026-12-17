import { api, type Id } from "@eva/backend";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { tokenizedToDisplayText } from "@eva/shared/mentionText";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconBookmark, IconBookmarkPlus, IconFileText, IconX } from "@tabler/icons-react-native";
import { Attachment, Attachments, PROMPT_INPUT_CHIP, PromptInputChip } from "@vvedantb/native-ui/ai";
import { Sheet, SheetBody, SheetContent, SheetHeader, SheetRow, SheetTitle } from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useState, type ReactNode } from "react";
import { Pressable, View } from "react-native";
import { ComposerMentionChips } from "@/chat/MentionChip";
import { QuoteChips, type Quotes } from "@/chat/Quotes";
import type { useAttachments } from "@/chat/useAttachments";
import type { useMentionComposer } from "@/chat/useMentionComposer";
import { fromNow } from "@/ui/format";
import { useScheme } from "@/ui/theme";

type StashEntry = FunctionReturnType<typeof api.promptStash.listForRepo>[number];
type Composer = ReturnType<typeof useMentionComposer>;
type ComposerAttachments = ReturnType<typeof useAttachments>;

function mutedFooterFill(theme: { muted: string; background: string }): string {
  const channel = (hex: string, at: number) => Number.parseInt(hex.slice(at, at + 2), 16);
  const mix = (at: number) =>
    Math.round(0.7 * channel(theme.muted, at) + 0.3 * channel(theme.background, at))
      .toString(16)
      .padStart(2, "0");
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}

/**
 * The composer's `header`: the quotes (a chat only), the pending review
 * comments (`reviewChips`, null when there are none) and the `@` / `#` / `/`
 * picks as chips (`ComposerMentionChips`), or `undefined` when there is
 * nothing. Attachments float above the field instead (`FloatingAttachmentChips`). `PromptInput` pads a header row for any header it gets, so an
 * empty one must not be passed at all.
 */
export function composerHeader(
  composer: Composer,
  quotes?: Pick<Quotes, "items" | "remove">,
  reviewChips: ReactNode = null,
): ReactNode {
  if (reviewChips === null && composer.picks.length === 0 && (quotes?.items.length ?? 0) === 0) return undefined;
  return (
    <>
      {quotes ? <QuoteChips quotes={quotes} /> : null}
      {reviewChips}
      <ComposerMentionChips picks={composer.picks} onRemove={composer.removePick} />
    </>
  );
}

/** A composer's pending attachments as removable chips; nothing when there are none. Also the preview comment reply box's header. */
export function AttachmentChips({ attachments }: { attachments: Pick<ComposerAttachments, "items" | "remove"> }) {
  if (attachments.items.length === 0) return null;
  return (
    <Attachments>
      {attachments.items.map((item) => (
        <Attachment key={item.id} data={item} onRemove={() => attachments.remove(item.id)} />
      ))}
    </Attachments>
  );
}

/**
 * The attachment chips over the composer, on no backdrop: the chat shows
 * around them, as the web's floating chips row. Each chip keeps its own fill.
 * Nothing while there are no attachments.
 */
export function FloatingAttachmentChips({ attachments }: { attachments: Pick<ComposerAttachments, "items" | "remove"> }) {
  if (attachments.items.length === 0) return null;
  return (
    <View className="px-3 pb-2">
      <AttachmentChips attachments={attachments} />
    </View>
  );
}

/**
 * Every footer chip's shape: the web `text-xs font-normal`, as Eva overrides
 * the `ModelPicker` trigger, at the kit's phone size (36 high in a 44 bar, so
 * a tap lands on the chip, not the field above) in place of the web 28.
 */
export const FOOTER_CHIP = { size: "touch", weight: "normal" } as const;

/** The web footer chips' `text-muted-foreground`. */
export function useFooterChipColor() {
  return EVA_THEME[useScheme()].mutedForeground;
}

/**
 * Eva's web under-composer bar (`ChatComposer` `mutedBar`): flush under the
 * field, 12 in from each side (`w-[calc(100%-1.5rem)]`), `bg-muted/70`, the
 * bottom corners at `rounded-b-surface` (16), `px-2 py-0.5 gap-0.5`. It holds
 * `leading` (a branch chip), the stash chip while anything is stashed (or,
 * on the phone, while the draft could be stashed), and `model` at the end.
 * Nothing to hold: no bar, as the web.
 *
 * Each chip opens a bottom sheet in place of the web popover. The chips are
 * 36 high (`FOOTER_CHIP`) and the bar 44 (`py-1`), so each chip's 44 target
 * stays inside the bar; the web 28 chips in a 32 bar are a mouse's density.
 */
export function ComposerFooter({
  leading,
  status,
  repoId,
  composer,
  attachments,
  model,
}: {
  leading?: ReactNode;
  status?: ReactNode;
  repoId: Id<"githubRepos"> | undefined;
  composer: Composer;
  attachments: ComposerAttachments;
  model?: ReactNode;
}) {
  const theme = EVA_THEME[useScheme()];
  const simpleModelPicker = useSimpleViewPart("modelPicker");
  const entries = useQuery(api.promptStash.listForRepo, repoId ? { repoId } : "skip") ?? [];
  const hasDraft = composer.text.trim() !== "" || attachments.items.length > 0;
  const stash =
    repoId && (entries.length > 0 || hasDraft) ? (
      <StashChip repoId={repoId} entries={entries} composer={composer} attachments={attachments} />
    ) : null;
  const modelChip = simpleModelPicker ? null : model;
  if (!leading && !status && !stash && !modelChip) return null;
  return (
    <View
      className="mx-3 flex-row items-center gap-0.5 px-2 py-1"
      style={{ backgroundColor: mutedFooterFill(theme), borderBottomLeftRadius: 16, borderBottomRightRadius: 16 }}
    >
      {leading ? (
        <View className="flex-1 flex-row" style={{ minWidth: LEADING_MIN_WIDTH, maxWidth: "40%" }}>
          {leading}
        </View>
      ) : null}
      {status ? <View className="min-w-0 shrink flex-row items-center gap-0.5">{status}</View> : null}
      {stash ? <View className="shrink-0">{stash}</View> : null}
      {modelChip ? <View className="ml-auto min-w-0 shrink">{modelChip}</View> : null}
    </View>
  );
}

const LEADING_MIN_WIDTH =
  2 * PROMPT_INPUT_CHIP.paddingX + PROMPT_INPUT_CHIP.iconSize + 2 * PROMPT_INPUT_CHIP.gap + PROMPT_INPUT_CHIP.chevronSize;

/**
 * A footer chip's bottom sheet: the title, then `children` in a scroll view
 * (`SheetBody`) capped at 60% of the screen, so a long list keeps the sheet
 * in one hand's reach and scrolls; with the keyboard up it scrolls in what is
 * left. `header` sits above the scroll (search, traits).
 */
export function FooterSheet({
  open,
  onOpenChange,
  title,
  header,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  header?: ReactNode;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="gap-3 px-3">
        <SheetHeader className="px-2">
          <SheetTitle>{title}</SheetTitle>
        </SheetHeader>
        {header}
        <SheetBody>{children}</SheetBody>
      </SheetContent>
    </Sheet>
  );
}

function previewSnippet(tokenized: string): string {
  const line = tokenizedToDisplayText(tokenized).replace(/\s+/g, " ").trim();
  return line.length === 0 ? "(attachments only)" : line;
}

function StashChip({
  repoId,
  entries,
  composer,
  attachments,
}: {
  repoId: Id<"githubRepos">;
  entries: StashEntry[];
  composer: Composer;
  attachments: ComposerAttachments;
}) {
  const color = useFooterChipColor();
  const [open, setOpen] = useState(false);
  const remove = useMutation(api.promptStash.remove);
  const add = useMutation(api.promptStash.add);
  const draft = composer.text.trim();
  const canStash = draft !== "" || attachments.items.length > 0;

  const stashDraft = () => {
    if (attachments.uploading) {
      toast.error("Wait for the attachments to upload");
      return;
    }
    const content = composer.tokenize(draft);
    const attachmentStorageIds = attachments.storageIds;
    composer.setText("");
    attachments.clear();
    setOpen(false);
    add({ repoId, content, attachmentStorageIds: attachmentStorageIds.length > 0 ? attachmentStorageIds : undefined })
      .then((result) => {
        if (result.evicted) toast("Oldest stash removed (limit 20 per app).");
      })
      .catch(() => {
        toast.error("Could not stash prompt.");
        composer.restore(content);
      });
  };

  const restore = (entry: StashEntry) => {
    if (entry.attachments.length > 0) {
      toast.error("This stash has attachments this composer cannot accept.");
      return;
    }
    composer.restore(entry.content);
    setOpen(false);
    remove({ id: entry._id }).catch(() => toast.error("Restored, but could not remove stash entry."));
  };

  return (
    <>
      <PromptInputChip
        icon={<IconBookmark size={PROMPT_INPUT_CHIP.iconSize} color={color} />}
        label="Stash"
        count={entries.length > 0 ? entries.length : undefined}
        chevron={false}
        {...FOOTER_CHIP}
        color={color}
        accessibilityLabel={`Prompt stash, ${entries.length} saved`}
        expanded={open}
        onPress={() => setOpen(true)}
      />
      <FooterSheet open={open} onOpenChange={setOpen} title={`Stash · ${entries.length}`}>
        <SheetRow
          icon={IconBookmarkPlus}
          title="Stash this prompt"
          detail={canStash ? previewSnippet(draft) : "Write a prompt to stash it."}
          disabled={!canStash}
          onPress={stashDraft}
        />
        {entries.map((entry) => (
          <View key={entry._id} className="flex-row items-center">
            <View className="min-w-0 flex-1">
              <SheetRow
                icon={IconFileText}
                title={previewSnippet(entry.content)}
                detail={[
                  fromNow(entry._creationTime),
                  entry.attachments.length > 0
                    ? `${entry.attachments.length} attachment${entry.attachments.length === 1 ? "" : "s"}`
                    : undefined,
                ]
                  .filter(Boolean)
                  .join(" · ")}
                onPress={() => restore(entry)}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Delete stash"
              className="size-11 items-center justify-center rounded-full active:opacity-70"
              onPress={() => {
                remove({ id: entry._id }).catch(() => toast.error("Could not delete stash."));
              }}
            >
              <IconX size={16} color={color} />
            </Pressable>
          </View>
        ))}
      </FooterSheet>
    </>
  );
}
