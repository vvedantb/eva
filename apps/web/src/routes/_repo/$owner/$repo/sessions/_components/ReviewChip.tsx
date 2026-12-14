import { api, type Doc } from "@eva/backend";
import { REVIEW_COMMENT_COPY } from "@eva/shared";
import { useMutation } from "convex/react";
import {
  Button,
  cn,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@vvedantb/ui";
import { IconEye, IconEyeCheck } from "@tabler/icons-react";
import { COMPOSER_CHIP_CLASS } from "@/lib/components/chat/composerChip";
import { catchMutationError } from "@/lib/utils/mutationToast";

/**
 * Prototype (flag `reviewComments`): on the composer's chip row of a live
 * standalone session, "Ready for review" hands the session to reviewers.
 * While it is in review the chip reads "In review"; a click ends the review.
 */
export function ReviewChip({ session }: { session: Doc<"sessions"> }) {
  const setInReview = useMutation(api.sessions.setInReview);
  if (session.owner.kind !== "standalone" || session.archive !== undefined) {
    return null;
  }
  const inReview = session.reviewStartedAt !== undefined;
  const toggle = () => {
    void catchMutationError(
      setInReview({ id: session._id, inReview: !inReview }),
      "Couldn't change the review",
      "session-review-toggle",
    ).catch(() => undefined);
  };
  if (!inReview) {
    return (
      <Button
        type="button"
        variant="ghost"
        className={COMPOSER_CHIP_CLASS}
        onClick={toggle}
      >
        <IconEye className="size-3.5 shrink-0 text-muted-foreground" />
        {REVIEW_COMMENT_COPY.readyForReview}
      </Button>
    );
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          className={cn(
            COMPOSER_CHIP_CLASS,
            "bg-accent-soft text-accent-soft-foreground hover:bg-accent-soft",
          )}
          onClick={toggle}
        >
          <IconEyeCheck className="size-3.5 shrink-0" />
          {REVIEW_COMMENT_COPY.inReview}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{REVIEW_COMMENT_COPY.inReviewHint}</TooltipContent>
    </Tooltip>
  );
}
