import { useState } from "react";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Textarea,
  tokenTransition,
} from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import { IconPencil, IconX } from "@tabler/icons-react";
import { citationPreview } from "@eva/shared/assistantCitation";
import { QuoteCard } from "@/lib/components/chat/QuoteCard";
import { usePendingCitations } from "@/lib/contexts/PendingCitationsContext";

export function PendingQuotesPanel() {
  const citations = usePendingCitations();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState("");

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
            <div key={citation.id} className="flex items-start gap-1">
              <div className="min-w-0 flex-1 space-y-1">
                <QuoteCard
                  text={citation.text}
                  lines={2}
                  onShow={() => citations.reveal(citation.messageId)}
                />
                {citation.comment ? (
                  <p className="line-clamp-2 pl-2.5 text-xs text-foreground">
                    {citation.comment}
                  </p>
                ) : null}
              </div>
              <Popover
                open={editingId === citation.id}
                onOpenChange={(open) => {
                  if (open) {
                    setEditingId(citation.id);
                    setDraft(citation.comment);
                    return;
                  }
                  setEditingId(null);
                }}
              >
                <PopoverTrigger asChild>
                  <Button
                    type="button"
                    size="icon-xs"
                    variant="ghost"
                    className="shrink-0 text-muted-foreground"
                    aria-label={
                      citation.comment
                        ? "Edit note on quote"
                        : "Add note to quote"
                    }
                  >
                    <IconPencil className="size-3" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent
                  align="end"
                  className="w-72 space-y-2 p-3"
                  onPointerDown={(event) => event.stopPropagation()}
                >
                  <Textarea
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    placeholder="Add a note about this quote"
                    rows={3}
                    className="text-xs"
                  />
                  <div className="flex justify-end gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      onClick={() => setEditingId(null)}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => {
                        citations.updateComment(citation.id, draft);
                        setEditingId(null);
                      }}
                    >
                      Save
                    </Button>
                  </div>
                </PopoverContent>
              </Popover>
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
