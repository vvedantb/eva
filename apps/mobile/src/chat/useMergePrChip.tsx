import { api, type Id, type PrOwnerRef } from "@eva/backend";
import {
  CONFLICT_POLL_MS,
  canMergePr,
  isLivePrState,
  mergeChipLabel,
  type PrOverview,
} from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useAction, useQuery } from "convex/react";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { MergePrDialog } from "@/reviews/MergePrDialog";

type Loaded = {
  repoId: Id<"githubRepos">;
  prNumber: number;
  overview: PrOverview;
};

/** Offers a merge only while the chat's open primary PR can merge. */
export function useMergePrChip(
  owner: PrOwnerRef | undefined,
  working: boolean,
): {
  merge: { label: string; onPress: () => void } | undefined;
  dialog: ReactNode;
} {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const prs = useQuery(
    api.pullRequests.listForOwner,
    owner && !hideGitDetails ? { owner } : "skip",
  );
  const getOverview = useAction(api.github.getPullRequestOverview);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [open, setOpen] = useState(false);

  const pr = working
    ? undefined
    : prs?.find((row) => row.primary && isLivePrState(row.state));
  const repoId = pr?.repoId;
  const prNumber = pr?.prNumber;

  const read = useCallback(() => {
    if (repoId === undefined || prNumber === undefined) return;
    getOverview({ repoId, prNumber }).then(
      (overview) => setLoaded({ repoId, prNumber, overview }),
      () => undefined,
    );
  }, [getOverview, repoId, prNumber]);

  useEffect(() => {
    read();
    const timer = setInterval(read, CONFLICT_POLL_MS);
    return () => clearInterval(timer);
  }, [read]);

  const current =
    loaded !== null && loaded.repoId === repoId && loaded.prNumber === prNumber
      ? loaded
      : null;
  const mergeable =
    current !== null && canMergePr(current.overview) ? current : null;

  return {
    merge: mergeable
      ? {
          label: mergeChipLabel(mergeable.overview),
          onPress: () => setOpen(true),
        }
      : undefined,
    dialog: mergeable ? (
      <MergePrDialog
        repoId={mergeable.repoId}
        overview={mergeable.overview}
        open={open}
        onOpenChange={setOpen}
        onDone={read}
      />
    ) : null,
  };
}
