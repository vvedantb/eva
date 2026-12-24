import { useState } from "react";
import type { Id } from "@eva/backend";
import {
  Button,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Tabs,
  TabsList,
  TabsTrigger,
  TabsTransition,
} from "@vvedantb/ui";
import { IconMessage, IconTrash, IconX } from "@tabler/icons-react";
import { usePendingReviewComments } from "@/lib/contexts/PendingReviewCommentsContext";
import { PrCommentForm } from "./PrCommentForm";
import type { ReviewEvent } from "@eva/shared";
import { PrReviewForm } from "./PrReviewForm";

type ComposerMode = "comment" | "review";
const PR_COMPOSER_MODES: ReadonlyArray<ComposerMode> = ["comment", "review"];

export function PrComposer({
  repoId,
  prNumber,
  headSha,
  isOpen,
  onPosted,
}: {
  repoId: Id<"githubRepos">;
  prNumber: number;
  headSha: string;
  isOpen: boolean;
  onPosted: () => void;
}) {
  const review = usePendingReviewComments();
  const pending = review?.comments.length ?? 0;
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<ComposerMode>("comment");
  const [commentBody, setCommentBody] = useState("");
  const [reviewBody, setReviewBody] = useState("");
  const [reviewEvent, setReviewEvent] = useState<ReviewEvent>("COMMENT");
  const [sending, setSending] = useState(false);
  const canReview = review !== null && isOpen;
  const activeMode: ComposerMode = canReview ? mode : "comment";

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (sending) return;
        if (next) setMode(pending > 0 ? "review" : "comment");
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          size="icon"
          variant="secondary"
          className="relative bg-popover/95 backdrop-blur-md smooth-shadow-ring-md"
          aria-label={
            pending > 0
              ? `Review pull request, ${pending} ${pending === 1 ? "comment" : "comments"} pending`
              : "Comment on pull request"
          }
        >
          <IconMessage aria-hidden />
          {pending > 0 ? (
            <span
              aria-hidden
              className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-primary px-1 text-3xs font-medium tabular-nums text-primary-foreground"
            >
              {pending}
            </span>
          ) : null}
        </Button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        sideOffset={8}
        className="w-[min(26rem,calc(100vw-2rem))] p-3"
        aria-label="Pull request composer"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          {canReview ? (
            <Tabs
              value={activeMode}
              onValueChange={(value) => {
                if (sending) return;
                if (value === "comment" || value === "review") setMode(value);
              }}
            >
              <TabsList size="sm" variant="segmented" className="h-8">
                <TabsTrigger value="comment">Comment</TabsTrigger>
                <TabsTrigger value="review">
                  {pending > 0 ? `Review (${pending})` : "Review"}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          ) : (
            <p className="text-sm font-medium">Comment on pull request</p>
          )}
          <div className="flex items-center gap-1">
            {activeMode === "review" && pending > 0 ? (
              <Button
                size="icon-xs"
                variant="ghost"
                aria-label="Discard pending line comments"
                title="Discard pending line comments"
                onClick={() => review?.clear()}
              >
                <IconTrash aria-hidden />
              </Button>
            ) : null}
            <Button
              size="icon-xs"
              variant="ghost"
              aria-label="Close composer"
              disabled={sending}
              onClick={() => setOpen(false)}
            >
              <IconX aria-hidden />
            </Button>
          </div>
        </div>
        <TabsTransition value={activeMode} order={PR_COMPOSER_MODES}>
          {activeMode === "comment" ? (
            <PrCommentForm
              repoId={repoId}
              prNumber={prNumber}
              body={commentBody}
              onBodyChange={setCommentBody}
              posting={sending}
              onPostingChange={setSending}
              onPosted={() => {
                setCommentBody("");
                setOpen(false);
                onPosted();
              }}
            />
          ) : (
            <PrReviewForm
              repoId={repoId}
              prNumber={prNumber}
              headSha={headSha}
              body={reviewBody}
              onBodyChange={setReviewBody}
              event={reviewEvent}
              onEventChange={setReviewEvent}
              submitting={sending}
              onSubmittingChange={setSending}
              onSubmitted={() => {
                setReviewBody("");
                setOpen(false);
                onPosted();
              }}
            />
          )}
        </TabsTransition>
      </PopoverContent>
    </Popover>
  );
}
