import { Button, tokenTransition } from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import { IconX } from "@tabler/icons-react";
import { citationPreview } from "@eva/shared/assistantCitation";
import { QuoteCard } from "@/lib/components/chat/QuoteCard";
import { usePendingCitations } from "@/lib/contexts/PendingCitationsContext";

export function PendingQuotesPanel() {
  const citations = usePendingCitations();

  if (!citations) return null;

  return (
    <AnimatePresence initial={false}>
      {citations.items.length > 0 ? (
        <m.div
          key="pending-quotes"
          data-testid="pending-quotes"
          className="flex max-h-48 flex-col gap-2 overflow-y-auto rounded-t-surface bg-surface-secondary/50 px-2.5 py-2"
          initial={{ opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 8 }}
          transition={tokenTransition.base}
        >
          {citations.items.map((citation) => (
            <div key={citation.id} className="flex items-center gap-1">
              <div className="min-w-0 flex-1">
                <QuoteCard
                  text={citation.text}
                  lines={1}
                  onShow={() => citations.reveal(citation.messageId)}
                />
              </div>
              <Button
                type="button"
                size="icon-xs"
                variant="ghost"
                className="shrink-0 text-muted-foreground"
                aria-label={`Remove quote: ${citationPreview(citation)}`}
                onClick={() => citations.remove(citation.id)}
              >
                <IconX className="size-3" />
              </Button>
            </div>
          ))}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
