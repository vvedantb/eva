import { useRef, useState } from "react";
import { m } from "motion/react";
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
import { PREVIEW_COMMENTS_COPY } from "@eva/shared/previewComments";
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

interface AnnotationCommentCardProps {
  cardRef: (node: HTMLDivElement | null) => void;
  context: PreviewAnnotationContext;
  position: { left: number; top: number };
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
  onSubmit,
  onCancel,
  isSubmitting,
}: AnnotationCommentCardProps) {
  const [text, setText] = useState("");
  const attachments = usePromptInputAttachments();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const reactName = context.reactComponents[0];
  const previewText =
    context.textContent.length > 60
      ? `${context.textContent.slice(0, 57)}...`
      : context.textContent;
  const prettyHtml = context.outerHTML.replace(/></g, ">\n<");
  const styles = styleLines(context);

  function handleSubmit() {
    const trimmed = text.trim();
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
        autoFocus
        value={text}
        onChange={(event) => setText(event.target.value)}
        onPaste={(event) => {
          const images = Array.from(event.clipboardData.files).filter((file) =>
            isImageContentType(file.type),
          );
          if (images.length === 0) return;
          event.preventDefault();
          addFiles(images);
        }}
        placeholder={PREVIEW_COMMENTS_COPY.notePlaceholder}
        className="min-h-20 resize-none text-sm"
        onKeyDown={(event) => {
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
          disabled={!text.trim() || isSubmitting}
        >
          {PREVIEW_COMMENTS_COPY.submit}
        </Button>
      </div>
    </m.div>
  );
}
