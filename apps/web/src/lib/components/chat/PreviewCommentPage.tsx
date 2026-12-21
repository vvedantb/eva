import type { PreviewCommentDisplay } from "@eva/shared/previewAnnotationDisplay";
import { IconArrowUpRight, IconWorld } from "@tabler/icons-react";
import { cn } from "@vvedantb/ui";
import { useOpenPreviewPage } from "@/lib/contexts/OpenPreviewPageContext";

export function PreviewCommentPage({
  messageId,
  comment: { pagePath, pageTitle },
}: {
  messageId: string;
  comment: PreviewCommentDisplay;
}) {
  const openPreviewPage = useOpenPreviewPage();
  return (
    // design-check-ignore-next-line — a content-width page chip; Button forces control height and padding
    <button
      type="button"
      disabled={!openPreviewPage}
      onClick={() => openPreviewPage?.({ messageId, pagePath })}
      title={openPreviewPage ? "Open in preview" : undefined}
      className={cn(
        "group mb-1.5 flex w-fit max-w-full min-w-0 items-center gap-1.5 rounded-control bg-foreground/6 py-1 pr-2 pl-1.5 text-left text-xs text-foreground",
        openPreviewPage && "transition-colors hover:bg-foreground/11",
      )}
    >
      <IconWorld className="size-3.5 shrink-0 text-muted-foreground" aria-hidden />
      {pageTitle ? (
        <span className="min-w-0 shrink truncate font-medium">{pageTitle}</span>
      ) : null}
      <span className="min-w-0 shrink-[2] truncate font-mono text-2xs text-muted-foreground">
        {pagePath}
      </span>
      {openPreviewPage ? (
        <IconArrowUpRight
          className="size-3.5 shrink-0 text-muted-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
          aria-hidden
        />
      ) : null}
    </button>
  );
}
