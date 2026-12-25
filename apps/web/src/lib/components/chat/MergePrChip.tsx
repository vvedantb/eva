import { useAction } from "convex/react";
import {
  useQuery as useTanstackQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { api, type Id, type PrOwnerRef } from "@eva/backend";
import {
  CONFLICT_POLL_MS,
  canMergePr,
  isLivePrState,
  mergeChipLabel,
} from "@eva/shared";
import { IconGitMerge } from "@tabler/icons-react";
import { skipConfirmTitle } from "@vvedantb/ui";
import { useOwnerPullRequests } from "@/lib/components/pr-menu/useOwnerPullRequests";
import type { PrOverview } from "@/lib/components/reviews/_components/prOverviewMeta";
import { useMergePr } from "@/lib/components/reviews/_components/useMergePr";
import { prOverviewQuery } from "@/lib/prReviewQueries";
import { ComposerChip } from "./ComposerChip";

/** Shows only while the chat's open primary PR can merge. */
export function MergePrChip({ owner }: { owner: PrOwnerRef }) {
  const prs = useOwnerPullRequests(owner);
  const pr = prs.find((row) => row.primary && isLivePrState(row.state));
  if (!pr) return null;
  return (
    <PrimaryPrMerge key={pr._id} repoId={pr.repoId} prNumber={pr.prNumber} />
  );
}

function PrimaryPrMerge({
  repoId,
  prNumber,
}: {
  repoId: Id<"githubRepos">;
  prNumber: number;
}) {
  const getOverview = useAction(api.github.getPullRequestOverview);
  const queryClient = useQueryClient();
  const query = prOverviewQuery(getOverview, repoId, prNumber);
  const overview = useTanstackQuery({
    ...query,
    refetchInterval: CONFLICT_POLL_MS,
  });

  if (overview.data === undefined || !canMergePr(overview.data)) return null;

  return (
    <MergeableChip
      repoId={repoId}
      overview={overview.data}
      onDone={() => {
        void queryClient.invalidateQueries({ queryKey: query.queryKey });
      }}
    />
  );
}

function MergeableChip({
  repoId,
  overview,
  onDone,
}: {
  repoId: Id<"githubRepos">;
  overview: PrOverview;
  onDone: () => void;
}) {
  const { methodLabel, merging, requestMerge, dialog } = useMergePr({
    repoId,
    overview,
    onDone,
  });

  return (
    <>
      <ComposerChip
        disabled={merging}
        title={skipConfirmTitle(methodLabel)}
        onClick={requestMerge}
      >
        <IconGitMerge className="size-3.5 shrink-0 text-muted-foreground" />
        {mergeChipLabel(overview)}
      </ComposerChip>
      {dialog}
    </>
  );
}
