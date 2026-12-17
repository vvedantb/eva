import { useId, useRef, useState, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, m } from "motion/react";
import {
  Button,
  CodeBlock,
  CodeBlockCopyButton,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  PromptInputProvider,
  Textarea,
  springTransition,
  usePromptInputAttachments,
  type PromptInputMessage,
} from "@vvedantb/ui";
import { IconChevronRight, IconPaperclip } from "@tabler/icons-react";
import type { Id } from "@eva/backend";
import {
  EMPTY_MENTION_DRAFT,
  MENTION_TRIGGERS,
  dismissMentionDraft,
  editMentionDraft,
  mentionDraftMenu,
  pickMention,
  tokenizeMentionDraft,
  type MentionDraft,
  type MentionItem,
} from "@eva/shared";
import {
  PREVIEW_COMMENTS_COPY,
  previewCommentMentionItems,
} from "@eva/shared/previewComments";
import { MentionPickerPopup } from "@/lib/components/mentions/MentionPickerPopup";
import { MentionRow } from "@/lib/components/mentions";
import {
  computeMentionPopupPlacement,
  type MentionPopupPlacement,
} from "@/lib/components/mentions/mentionPopupPosition";
import { usePeopleMentionItems } from "@/lib/hooks/usePeopleMentionItems";
import {
  acceptAttachmentFiles,
  isImageContentType,
} from "@/lib/components/attachments/attachmentMeta";
import { ChatAttachmentPreview } from "@/lib/components/chat/imageAttachments";
import {
  elementChip,
  type PreviewAnnotationContext,
} from "../_utils/-previewAnnotation";

function styleLines(
  context: PreviewAnnotationContext,
): { prop: string; value: string }[] {
  if (context.stylesSummary) {
    const out: { prop: string; value: string }[] = [];
    for (const entry of context.stylesSummary.split("; ")) {
      const separator = entry.indexOf(": ");
      const prop = separator === -1 ? entry : entry.slice(0, separator);
      if (prop.length === 0) continue;
      out.push({
        prop,
        value: separator === -1 ? "" : entry.slice(separator + 2),
      });
    }
    return out;
  }
  return Object.entries(context.computedStyles)
    .filter(([, value]) => value.length > 0)
    .map(([prop, value]) => ({ prop, value }));
}

/**
 * The card's `@` picker over a plain textarea: Eva and the repo's teammates,
 * with the chat's trigger, filter and pick rules (`mentionDraftMenu`). The
 * injected direct-link card runs the same draft functions.
 */
function useCommentMentions(repoId: Id<"githubRepos"> | undefined) {
  const people: MentionItem[] = previewCommentMentionItems(
    usePeopleMentionItems(repoId),
  );
  const [draft, setDraft] = useState<MentionDraft>(EMPTY_MENTION_DRAFT);
  const [selected, setSelected] = useState(0);
  const [anchor, setAnchor] = useState<DOMRect | null>(null);
  const menu = mentionDraftMenu(draft, { mentions: people, skills: [] });
  const rows = menu?.rows ?? [];
  const index = Math.min(selected, Math.max(0, rows.length - 1));

  const edit = (next: MentionDraft, field: HTMLTextAreaElement) => {
    setDraft(next);
    setSelected(0);
    setAnchor(field.getBoundingClientRect());
  };

  const pick = (item: MentionItem, field: HTMLTextAreaElement | null) => {
    if (!menu) return;
    const next = pickMention(draft, menu.trigger, item);
    setDraft(next);
    setSelected(0);
    if (!field) return;
    const caret =
      (next.inserted?.startIndex ?? 0) + (next.inserted?.token.length ?? 0) + 1;
    requestAnimationFrame(() => {
      field.focus();
      field.setSelectionRange(caret, caret);
    });
  };

  /** Arrow keys move, Enter or Tab picks, Esc closes; true when the picker took the key. */
  const handleKey = (
    event: KeyboardEvent<HTMLTextAreaElement>,
  ): boolean => {
    if (!menu) return false;
    if (event.key === "ArrowDown" && rows.length > 0) {
      setSelected((index + 1) % rows.length);
      return true;
    }
    if (event.key === "ArrowUp" && rows.length > 0) {
      setSelected((index - 1 + rows.length) % rows.length);
      return true;
    }
    const row = rows[index];
    if ((event.key === "Enter" || event.key === "Tab") && !event.shiftKey && row) {
      pick(row, event.currentTarget);
      return true;
    }
    if (event.key === "Escape") {
      setDraft(dismissMentionDraft(draft));
      return true;
    }
    return false;
  };

  const placement: MentionPopupPlacement | null =
    menu && anchor
      ? { ...computeMentionPopupPlacement(anchor), width: anchor.width }
      : null;

  return {
    text: draft.text,
    tokenized: tokenizeMentionDraft(draft),
    setText: (text: string, field: HTMLTextAreaElement) =>
      edit(editMentionDraft(draft, text), field),
    handleKey,
    pick,
    picker: placement ? { rows, index, placement } : null,
  };
}

interface AnnotationCommentCardProps {
  cardRef: (node: HTMLDivElement | null) => void;
  context: PreviewAnnotationContext;
  position: { left: number; top: number };
  /** Undefined only on the parity dev page: Eva is then the one `@` row. */
  repoId: Id<"githubRepos"> | undefined;
  /** `feedback` is the wire text: picked mentions as `@[Name](id)` tokens. */
  onSubmit: (feedback: string, files: PromptInputMessage["files"]) => void;
  onCancel: () => void;
  isSubmitting: boolean;
}

/**
 * The comment card over a preview element. It holds its own attachments
 * (pasted images, dropped or picked files) under the chat composer's rules
 * and look; the layer uploads them when the comment is sent.
 */
export function AnnotationCommentCard(props: AnnotationCommentCardProps) {
  return (
    <PromptInputProvider>
      <CommentCard {...props} />
    </PromptInputProvider>
  );
}

function CommentCard({
  cardRef,
  context,
  position,
  repoId,
  onSubmit,
  onCancel,
  isSubmitting,
}: AnnotationCommentCardProps) {
  const mentions = useCommentMentions(repoId);
  const [field, setField] = useState<HTMLTextAreaElement | null>(null);
  const attachments = usePromptInputAttachments();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const listboxId = useId();
  const reactName = context.reactComponents[0];
  const previewText =
    context.textContent.length > 60
      ? `${context.textContent.slice(0, 57)}...`
      : context.textContent;
  const prettyHtml = context.outerHTML.replace(/></g, ">\n<");
  const styles = styleLines(context);

  function handleSubmit() {
    const trimmed = mentions.tokenized.trim();
    if (!trimmed || isSubmitting) return;
    onSubmit(trimmed, attachments.files);
  }

  function addFiles(files: File[]) {
    if (files.length === 0 || isSubmitting) return;
    const accepted = acceptAttachmentFiles(files, attachments.files.length);
    if (accepted.length > 0) attachments.add(accepted);
  }

  return (
    <m.div
      ref={cardRef}
      initial={{ opacity: 0, scale: 0.96 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.96 }}
      transition={springTransition}
      className="pointer-events-auto fixed z-50 w-[min(20rem,calc(100vw-2rem))] rounded-lg bg-popover p-3 smooth-shadow-ring-lg"
      style={{ left: position.left, top: position.top }}
      onDragOver={(event) => {
        if (event.dataTransfer.types.includes("Files")) event.preventDefault();
      }}
      onDrop={(event) => {
        const dropped = Array.from(event.dataTransfer.files);
        if (dropped.length === 0) return;
        event.preventDefault();
        addFiles(dropped);
      }}
    >
      <Collapsible open={detailsOpen} onOpenChange={setDetailsOpen}>
        <div className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <CollapsibleTrigger className="motion-press flex min-w-0 shrink-0 items-center gap-1.5 active:scale-[0.98] [&[data-state=open]>svg]:rotate-90">
            <IconChevronRight
              size={13}
              aria-hidden
              className="shrink-0 transition-transform duration-[var(--motion-base)]"
            />
            <span className="rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-foreground">
              {elementChip(context)}
            </span>
            {reactName ? (
              <span className="rounded-md border border-border bg-card px-1.5 py-0.5">
                {reactName}
              </span>
            ) : null}
          </CollapsibleTrigger>
          {previewText ? (
            <span className="min-w-0 truncate italic">{previewText}</span>
          ) : null}
        </div>

        {context.accessibility ? (
          <p className="mb-2 truncate text-2xs text-muted-foreground">
            {context.accessibility}
          </p>
        ) : null}

        <CollapsibleContent>
          <div className="mb-2 space-y-2">
            <CodeBlock code={prettyHtml} language="html" className="text-xs">
              <CodeBlockCopyButton />
              <pre className="max-h-40 overflow-auto p-3 text-xs">
                <code>{prettyHtml}</code>
              </pre>
            </CodeBlock>
            {styles.length > 0 ? (
              <div className="max-h-32 space-y-0.5 overflow-auto font-mono text-xs">
                {styles.map((line, index) => (
                  <div key={`${line.prop}-${index}`} className="flex gap-1.5">
                    <span className="shrink-0 text-muted-foreground">
                      {line.prop}:
                    </span>
                    <span className="min-w-0 break-all text-foreground">
                      {line.value}
                    </span>
                  </div>
                ))}
              </div>
            ) : null}
          </div>
        </CollapsibleContent>
      </Collapsible>

      <ChatAttachmentPreview className="mb-2" />
      <Textarea
        ref={setField}
        autoFocus
        value={mentions.text}
        onChange={(event) =>
          mentions.setText(event.target.value, event.currentTarget)
        }
        onPaste={(event) => {
          const images = Array.from(event.clipboardData.files).filter((file) =>
            isImageContentType(file.type),
          );
          if (images.length === 0) return;
          event.preventDefault();
          addFiles(images);
        }}
        placeholder={PREVIEW_COMMENTS_COPY.notePlaceholder}
        aria-expanded={mentions.picker !== null}
        aria-controls={mentions.picker ? listboxId : undefined}
        className="min-h-20 resize-none text-sm"
        onKeyDown={(event) => {
          if (mentions.handleKey(event)) {
            event.preventDefault();
            return;
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
            return;
          }
          if (event.key === "Enter" && !event.shiftKey) {
            event.preventDefault();
            handleSubmit();
          }
        }}
      />
      <div className="mt-2 flex items-center justify-end gap-2">
        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          aria-label="Attach files"
          className="mr-auto"
          onClick={() => fileInputRef.current?.click()}
          disabled={isSubmitting}
        >
          <IconPaperclip className="size-4" />
        </Button>
        <input
          ref={fileInputRef}
          type="file"
          multiple
          className="hidden"
          onChange={(event) => {
            addFiles(Array.from(event.target.files ?? []));
            event.target.value = "";
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={onCancel}
          disabled={isSubmitting}
        >
          Cancel
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleSubmit}
          disabled={!mentions.text.trim() || isSubmitting}
        >
          {PREVIEW_COMMENTS_COPY.submit}
        </Button>
      </div>
      {createPortal(
        <AnimatePresence>
          {mentions.picker ? (
            <MentionPickerPopup
              key="mentions"
              title={MENTION_TRIGGERS.at.title}
              listboxId={listboxId}
              placement={mentions.picker.placement}
              items={mentions.picker.rows}
              selectedIndex={mentions.picker.index}
              onSelectItem={(item) => mentions.pick(item, field)}
              renderItem={(item) => (
                <MentionRow
                  prefix={MENTION_TRIGGERS.at.char}
                  label={item.label}
                  badge={item.badge}
                  personUserId={item.personUserId}
                />
              )}
            />
          ) : null}
        </AnimatePresence>,
        document.body,
      )}
    </m.div>
  );
}
