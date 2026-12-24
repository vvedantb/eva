import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  cn,
  Button,
  Spinner,
  Textarea,
  toast,
} from "@vvedantb/ui";
import { IconCheck, IconX } from "@tabler/icons-react";
import {
  REVIEW_EVENT_OPTIONS,
  canSubmitReview,
  verdictSuccessTitle,
  type ReviewEvent,
} from "@eva/shared";
import { prDiffQuery } from "@/lib/prReviewQueries";
import { usePendingReviewComments } from "@/lib/contexts/PendingReviewCommentsContext";

export function PrReviewForm({
  repoId,
  prNumber,
  headSha,
  body,
  onBodyChange,
  event,
  onEventChange,
  submitting,
  onSubmittingChange,
  onSubmitted,
}: {
  repoId: Id<"githubRepos">;
  prNumber: number;
  headSha: string;
  body: string;
  onBodyChange: (body: string) => void;
  event: ReviewEvent;
  onEventChange: (event: ReviewEvent) => void;
  submitting: boolean;
  onSubmittingChange: (submitting: boolean) => void;
  onSubmitted: () => void;
}) {
  const review = usePendingReviewComments();
  const submitPrReview = useAction(api.github.submitPrReview);
  const getDiff = useAction(api.github.getPrDiff);
  const queryClient = useQueryClient();
  const [error, setError] = useState<string | null>(null);
  const pending = review?.comments ?? [];
  const comments = pending.flatMap((comment) =>
    comment.anchor === null
      ? []
      : [
          {
            path: comment.filePath,
            body: comment.text,
            line: comment.anchor.line,
            side: comment.anchor.side,
            startLine: comment.anchor.startLine,
            startSide: comment.anchor.startSide,
          },
        ],
  );
  const unanchored = pending.length - comments.length;
  const trimmed = body.trim();
  const canSubmit = canSubmitReview(event, trimmed, comments.length);

  const submit = () => {
    onSubmittingChange(true);
    setError(null);
    const readDiff = queryClient.getQueryData(
      prDiffQuery(getDiff, repoId, prNumber).queryKey,
    );
    submitPrReview({
      repoId,
      prNumber,
      headSha: readDiff?.headSha ?? headSha,
      event,
      body: trimmed,
      comments,
    })
      .then((result) => {
        for (const comment of pending) review?.remove(comment.id);
        toast.success(verdictSuccessTitle(result.state), {
          description:
            comments.length > 0
              ? `${comments.length} inline comment${comments.length === 1 ? "" : "s"} posted to GitHub.`
              : "Posted to GitHub as the eva app.",
        });
        onSubmitted();
      })
      .catch((cause: Error) => {
        setError(cause.message || "GitHub rejected the review.");
      })
      .finally(() => onSubmittingChange(false));
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {comments.length === 0
          ? "No line comments yet — select lines in Code to add them."
          : `${comments.length} line comment${comments.length === 1 ? "" : "s"} will be posted with this review.`}
        {unanchored > 0
          ? ` ${unanchored} cannot be anchored to a line and will be left out.`
          : ""}
      </p>
      <Textarea
        autoFocus
        value={body}
        onChange={(change) => onBodyChange(change.target.value)}
        placeholder={
          event === "REQUEST_CHANGES"
            ? "What has to change?"
            : "Leave a summary…"
        }
        aria-label="Review summary"
        disabled={submitting}
        className="min-h-20 text-sm"
      />
      <div
        className="flex flex-col gap-1"
        role="radiogroup"
        aria-label="Verdict"
      >
        {REVIEW_EVENT_OPTIONS.map((option) => (
          <button
            key={option.event}
            type="button"
            role="radio"
            aria-checked={event === option.event}
            onClick={() => onEventChange(option.event)}
            className={cn(
              "flex flex-col rounded-md px-2 py-1.5 text-left transition-colors",
              event === option.event ? "bg-surface-secondary" : "hover:bg-surface-secondary/60",
            )}
          >
            <span className="flex items-center gap-1.5 text-xs font-medium">
              {event === option.event ? (
                <IconCheck className="size-3.5 text-primary" aria-hidden />
              ) : (
                <span className="size-3.5" />
              )}
              {option.label}
            </span>
            <span className="pl-5 text-2xs text-muted-foreground">
              {option.hint}
            </span>
          </button>
        ))}
      </div>
      {error === null ? null : (
        <p className="flex items-start gap-1.5 text-xs text-destructive">
          <IconX className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button size="sm" onClick={submit} disabled={submitting || !canSubmit}>
          {submitting ? <Spinner size="sm" /> : null}
          Submit review
        </Button>
      </div>
    </div>
  );
}
