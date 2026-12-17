import { IconWorld } from "@tabler/icons-react";
import { QuoteCard } from "@/lib/components/chat/QuoteCard";
import { useOpenPreviewPage } from "@/lib/contexts/OpenPreviewPageContext";

/**
 * A preview comment's page, inside its chat bubble above the note, in the
 * quote card's look. A click opens that page in the surface's preview.
 */
export function PreviewCommentPage({
  messageId,
  pagePath,
}: {
  messageId: string;
  pagePath: string;
}) {
  const openPreviewPage = useOpenPreviewPage();
  return (
    <div className="mb-2">
      <QuoteCard
        text={pagePath}
        lines={2}
        icon={IconWorld}
        showLabel="Open in preview"
        onShow={
          openPreviewPage
            ? () => openPreviewPage({ messageId, pagePath })
            : undefined
        }
      />
    </div>
  );
}
