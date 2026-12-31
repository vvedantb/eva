import { useState } from "react";
import { useAction } from "convex/react";
import { api, type Id } from "@eva/backend";
import { Button, Spinner, Textarea } from "@vvedantb/ui";
import { prErrorMessage } from "@/lib/prReviewQueries";

export function PrCommentForm({
  repoId,
  prNumber,
  body,
  onBodyChange,
  posting,
  onPostingChange,
  onPosted,
}: {
  repoId: Id<"githubRepos">;
  prNumber: number;
  body: string;
  onBodyChange: (body: string) => void;
  posting: boolean;
  onPostingChange: (posting: boolean) => void;
  onPosted: () => void;
}) {
  const addComment = useAction(api.github.addPrComment);
  const [error, setError] = useState<string | null>(null);

  const trimmed = body.trim();
  const submit = () => {
    if (trimmed.length === 0 || posting) return;
    onPostingChange(true);
    setError(null);
    addComment({ repoId, prNumber, body: trimmed })
      .then(onPosted)
      .catch((cause: Error) => {
        setError(prErrorMessage(cause, "Couldn't post the comment"));
      })
      .finally(() => onPostingChange(false));
  };

  return (
    <div className="space-y-2">
      <Textarea
        autoFocus
        className="min-h-24 text-sm"
        value={body}
        placeholder="Leave a comment"
        aria-label="Comment on this pull request"
        disabled={posting}
        onChange={(event) => onBodyChange(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key === "Enter") {
            event.preventDefault();
            submit();
          }
        }}
      />
      {error === null ? null : (
        <p className="text-xs text-destructive">{error}</p>
      )}
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted-foreground">Posted as the eva app.</p>
        <Button
          size="sm"
          onClick={submit}
          disabled={trimmed.length === 0 || posting}
        >
          {posting ? <Spinner size="sm" /> : null}
          Comment
        </Button>
      </div>
    </div>
  );
}
