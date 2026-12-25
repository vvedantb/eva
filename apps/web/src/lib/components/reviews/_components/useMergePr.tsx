import { useState, type MouseEvent } from "react";
import { useAction } from "convex/react";
import { api, type Id } from "@eva/backend";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  CrossfadeIcon,
  Spinner,
  toast,
  useRequestConfirm,
} from "@vvedantb/ui";
import { IconGitMerge } from "@tabler/icons-react";
import {
  MERGE_METHODS,
  stackMergeTargets,
  type MergeMethod,
  readableServerError,
} from "@eva/shared";
import type { PrOverview } from "./prOverviewMeta";

/** The merge behind every Merge control: the method, the confirm dialog and the call. */
export function useMergePr({
  repoId,
  overview,
  onDone,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
  onDone: () => void;
}) {
  const mergePr = useAction(api.github.mergePullRequest);
  const [method, setMethod] = useState<MergeMethod>("squash");
  const [confirming, setConfirming] = useState(false);
  const [merging, setMerging] = useState(false);
  const { request: requestConfirm } = useRequestConfirm();

  const stackTargets = overview.stack ? stackMergeTargets(overview.stack) : [];
  const methodLabel =
    MERGE_METHODS.find((entry) => entry.value === method)?.label ?? "Merge";

  const runMerge = async () => {
    if (merging) return;
    setMerging(true);
    try {
      await mergePr({
        repoId,
        prNumber: overview.number,
        headSha: overview.headSha,
        method,
      });
      setConfirming(false);
      onDone();
    } catch (error) {
      toast.error(
        error instanceof Error
          ? readableServerError(error, "Could not merge the branch")
          : "Could not merge the branch",
      );
      onDone();
    }
    setMerging(false);
  };

  const requestMerge = (event: MouseEvent) =>
    requestConfirm(
      () => setConfirming(true),
      () => {
        void runMerge();
      },
      event,
    );

  const dialog = (
    <Dialog
      open={confirming}
      onOpenChange={(open) => {
        if (!merging) setConfirming(open);
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{methodLabel}?</DialogTitle>
          {stackTargets.length > 1 && overview.stack !== null ? (
            <DialogDescription>
              This merges {stackTargets.length} stacked pull requests into{" "}
              <span className="font-mono">{overview.stack.baseRef}</span> on
              GitHub, in this order. It cannot be undone from Eva.
            </DialogDescription>
          ) : (
            <DialogDescription>
              This merges <span className="font-mono">{overview.headRef}</span>{" "}
              into <span className="font-mono">{overview.baseRef}</span> on
              GitHub. It cannot be undone from Eva.
            </DialogDescription>
          )}
        </DialogHeader>
        {stackTargets.length > 1 ? (
          <ol className="space-y-1 rounded-surface bg-surface-secondary/50 px-3 py-2 text-sm">
            {stackTargets.map((entry) => (
              <li key={entry.number} className="flex min-w-0 gap-2">
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  #{entry.number}
                </span>
                <span className="truncate">{entry.title}</span>
              </li>
            ))}
          </ol>
        ) : null}
        <DialogFooter>
          <Button
            variant="ghost"
            onClick={() => setConfirming(false)}
            disabled={merging}
          >
            Cancel
          </Button>
          <Button onClick={() => void runMerge()} disabled={merging}>
            <CrossfadeIcon
              show={merging}
              trueKey="loading"
              falseKey="idle"
              variant="soft"
              className="relative flex size-3.5 items-center justify-center"
              whenTrue={<Spinner size="sm" />}
              whenFalse={<IconGitMerge size={14} />}
            />
            {merging ? "Merging" : methodLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );

  return { method, setMethod, methodLabel, merging, requestMerge, dialog };
}
