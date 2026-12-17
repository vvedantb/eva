import { Button, cn } from "@vvedantb/ui";
import type { PreviewCommentDisplay } from "@eva/shared/previewAnnotationDisplay";
import { useOpenPreviewPage } from "@/lib/contexts/OpenPreviewPageContext";
import { UserMessageAttachments } from "@/lib/components/chat/UserMessageAttachments";

const CHIP_CLASS =
  "min-w-0 truncate rounded-control border border-border bg-background px-1.5 py-0.5 font-mono text-foreground";

/**
 * The line under a preview comment's bubble: its page and element chips (the
 * comments card's chip look; no element chip when there is a screenshot), then
 * its screenshot and attachments as chat thumbs. The page chip opens that page in the surface's preview.
 */
export function PreviewCommentMeta({
  messageId,
  comment,
  images,
  className,
}: {
  messageId: string;
  comment: PreviewCommentDisplay;
  images: Array<{ url: string; contentType: string | null }>;
  className?: string;
}) {
  const openPreviewPage = useOpenPreviewPage();
  return (
    <div className={cn("flex min-w-0 max-w-full flex-col gap-1.5", className)}>
      <div className="flex min-w-0 max-w-full items-center gap-1.5 text-2xs">
        {openPreviewPage ? (
          <Button
            type="button"
            variant="ghost"
            size="xs"
            title="Open in preview"
            className={cn(
              CHIP_CLASS,
              "block h-auto text-2xs font-normal hover:bg-surface-secondary",
            )}
            onClick={() =>
              openPreviewPage({ messageId, pagePath: comment.pagePath })
            }
          >
            {comment.pagePath}
          </Button>
        ) : (
          <span className={CHIP_CLASS}>{comment.pagePath}</span>
        )}
        {comment.element !== null ? (
          <span className={CHIP_CLASS}>{comment.element}</span>
        ) : null}
      </div>
      <UserMessageAttachments attachments={images} className="mb-0" />
    </div>
  );
}
