import { useState, type ReactNode } from "react";
import {
  cn,
  Button,
  MessageAction,
  Popover,
  PopoverAnchor,
  PopoverContent,
  Textarea,
  toast,
} from "@vvedantb/ui";
import {
  IconThumbDown,
  IconThumbDownFilled,
  IconThumbUp,
  IconThumbUpFilled,
} from "@tabler/icons-react";
import type { FeedbackSentiment } from "@eva/shared/chatFeedback";

const PROMPTS: Record<FeedbackSentiment, string> = {
  positive: "What went well? (optional)",
  negative: "What went wrong? (optional)",
};

export type RateHandler = (
  sentiment: FeedbackSentiment | null,
  comment?: string,
) => Promise<unknown>;

const SENTIMENTS: FeedbackSentiment[] = ["positive", "negative"];

type Draft = { sentiment: FeedbackSentiment; text: string } | null;

export function thumbIcon(sentiment: FeedbackSentiment, active: boolean) {
  if (sentiment === "positive") return active ? IconThumbUpFilled : IconThumbUp;
  return active ? IconThumbDownFilled : IconThumbDown;
}

/**
 * A rating with its comment box: a thumb saves the rating at once and opens
 * the box; the active thumb again clears it. `RatingCommentPopover` shows the
 * box.
 */
export function useRatingDraft({
  onRate,
  sentiment,
  comment,
}: {
  onRate: RateHandler | undefined;
  sentiment: FeedbackSentiment | undefined;
  comment: string | undefined;
}) {
  const [draft, setDraft] = useState<Draft>(null);

  const save = (next: FeedbackSentiment | null, nextComment?: string) => {
    if (!onRate) return;
    void onRate(next, nextComment).catch(() =>
      toast.error("Could not save feedback"),
    );
  };

  const onThumb = (next: FeedbackSentiment) => {
    if (sentiment === next) {
      save(null);
      setDraft(null);
      return;
    }
    save(next);
    setDraft({ sentiment: next, text: comment ?? "" });
  };

  return { draft, setDraft, save, onThumb };
}

export function RatingCommentPopover({
  rating,
  anchor,
  children,
}: {
  rating: ReturnType<typeof useRatingDraft>;
  anchor: ReactNode;
  children?: ReactNode;
}) {
  const { draft, setDraft, save } = rating;
  return (
    <Popover
      open={draft !== null}
      onOpenChange={(next) => {
        if (!next) setDraft(null);
      }}
    >
      {anchor}
      {children}
      <PopoverContent
        align="start"
        className="w-72 space-y-2 p-3"
        onPointerDown={(event) => event.stopPropagation()}
      >
        <Textarea
          value={draft?.text ?? ""}
          onChange={(event) =>
            setDraft(
              draft ? { sentiment: draft.sentiment, text: event.target.value } : null,
            )
          }
          placeholder={draft ? PROMPTS[draft.sentiment] : undefined}
          rows={3}
          className="text-xs"
          autoFocus
        />
        <div className="flex justify-end gap-1.5">
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => setDraft(null)}
          >
            Skip
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={() => {
              if (draft) save(draft.sentiment, draft.text);
              setDraft(null);
            }}
          >
            Send
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

/** Inline thumbs with the comment box, for a recap card. */
export function ThumbsRating({
  onRate,
  sentiment,
  comment,
  labels,
}: {
  onRate: RateHandler;
  sentiment?: FeedbackSentiment;
  comment?: string;
  labels: Record<FeedbackSentiment, string>;
}) {
  const rating = useRatingDraft({ onRate, sentiment, comment });
  return (
    <RatingCommentPopover
      rating={rating}
      anchor={
        <PopoverAnchor asChild>
          <span className="inline-flex items-center gap-0.5">
            {SENTIMENTS.map((value) => {
              const active = sentiment === value;
              const Icon = thumbIcon(value, active);
              const label = labels[value];
              return (
                <MessageAction
                  key={value}
                  tooltip={active ? "Remove rating" : label}
                  label={label}
                  size="icon-xs"
                  aria-pressed={active}
                  onClick={() => rating.onThumb(value)}
                  className={cn(
                    "hit-target text-muted-foreground hover:text-foreground",
                    active && "text-foreground",
                  )}
                >
                  <Icon className="size-4" />
                </MessageAction>
              );
            })}
          </span>
        </PopoverAnchor>
      }
    />
  );
}
