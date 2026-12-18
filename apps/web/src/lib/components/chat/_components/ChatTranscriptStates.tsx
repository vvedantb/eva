import { useEffect } from "react";
import { record, sampled } from "@/lib/rum";
import { Button, CenteredSpinner, ConversationEmptyState } from "@vvedantb/ui";

export function ChatTranscriptLoading() {
  useEffect(() => {
    if (!sampled || document.hidden) return;
    const start = performance.now();
    return () => {
      if (!document.hidden) record("skeletonVisible", performance.now() - start);
    };
  }, []);
  return <CenteredSpinner label="Loading conversation" />;
}

export function ChatEmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: { label: string; onClick: () => void };
}) {
  if (!action) {
    return <ConversationEmptyState title={title} description={description} />;
  }
  return (
    <ConversationEmptyState>
      <div className="space-y-1">
        <h3 className="font-medium text-sm">{title}</h3>
        {description ? (
          <p className="text-muted-foreground text-sm">{description}</p>
        ) : null}
      </div>
      <Button size="sm" onClick={action.onClick}>
        {action.label}
      </Button>
    </ConversationEmptyState>
  );
}
