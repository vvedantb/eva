import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import { api } from "@eva/backend";
import { Button, Spinner } from "@vvedantb/ui";
import { AnimatePresence } from "motion/react";
import { prErrorMessage, prefetchPrReview } from "@/lib/prReviewQueries";
import type { PullRequestListState } from "@/lib/search-params";
import {
  RepoSectionGroup,
  useRepoGroupPreview,
} from "@/lib/components/sidebar/_components/RepoSectionGroup";
import {
  repoBasePaths,
  repoSubPathMatches,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  githubRepoPrimaryApp,
  repoDisplayLabel,
  type RepoWithLogo,
} from "@/lib/utils/repoGrouping";
import {
  PrRenameDialog,
  type PrToRename,
} from "@/lib/components/sidebar/_components/PrRenameDialog";
import { ReviewsSidebarRow } from "@/lib/components/sidebar/_components/ReviewsSidebarRow";
import { SharedLayoutNav } from "@/lib/components/sidebar/SharedLayoutNav";

interface ReviewsRepoGroupProps {
  apps: RepoWithLogo[];
  pathname: string;
  listState: PullRequestListState;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate?: () => void;
}

/**
 * One GitHub repo's PRs in the cross-repo Reviews sidebar. PRs belong to the
 * repo, not an app, so a monorepo's apps share one group, opened under the
 * root app when there is one. Each group calls GitHub only while open.
 */
export function ReviewsRepoGroup({
  apps,
  pathname,
  listState,
  open,
  onOpenChange,
  onNavigate,
}: ReviewsRepoGroupProps) {
  const repo = githubRepoPrimaryApp(apps);
  const repoId = repo._id;
  const basePath = repoBasePaths(repo)[0];
  const listPullRequests = useAction(api.github.listPullRequests);
  const runners = {
    diff: useAction(api.github.getPrDiff),
    overview: useAction(api.github.getPullRequestOverview),
    header: useAction(api.github.getPullRequestHeader),
  };
  const queryClient = useQueryClient();
  const [renaming, setRenaming] = useState<PrToRename | null>(null);

  const pullsQuery = useQuery({
    queryKey: ["pr", "list", repoId, listState],
    queryFn: () => listPullRequests({ repoId, state: listState }),
    enabled: open,
  });

  const rows = (pullsQuery.data ?? []).map((pr) => ({
    _id: String(pr.number),
    pr,
  }));
  const isActivePr = (prNumber: number) =>
    apps.some((app) =>
      repoSubPathMatches(app, pathname, `/reviews/${prNumber}`),
    );
  const { visible, showMore } = useRepoGroupPreview(
    rows,
    rows.find((row) => isActivePr(row.pr.number))?._id ?? null,
  );

  return (
    <RepoSectionGroup
      repos={apps}
      label={apps.length > 1 ? repo.name : repoDisplayLabel(repo)}
      open={open}
      onOpenChange={onOpenChange}
      dialogs={
        <PrRenameDialog
          repoId={repoId}
          pr={renaming}
          onClose={() => setRenaming(null)}
        />
      }
    >
      <SharedLayoutNav layoutId={`reviews-sidebar-nav-${repoId}`}>
        {pullsQuery.isPending ? (
          <div className="flex items-center justify-center py-3">
            <Spinner size="sm" />
          </div>
        ) : pullsQuery.data === undefined ? (
          <div className="space-y-2 px-2.5 py-3 text-center">
            <p className="text-xs text-destructive">
              {prErrorMessage(pullsQuery.error, "Couldn't load pull requests")}
            </p>
            <Button
              size="sm"
              variant="secondary"
              disabled={pullsQuery.isFetching}
              onClick={() => void pullsQuery.refetch()}
            >
              Retry
            </Button>
          </div>
        ) : rows.length === 0 ? (
          <div className="px-2.5 py-3 text-center">
            <p className="text-xs font-medium text-foreground">
              No {listState === "all" ? "" : `${listState} `}pull requests
            </p>
          </div>
        ) : (
          <>
            <AnimatePresence initial={false}>
              {visible.map(({ pr }) => (
                <ReviewsSidebarRow
                  key={pr.number}
                  pr={pr}
                  href={`${basePath}/reviews/${pr.number}/summary`}
                  githubUrl={pr.htmlUrl}
                  isActive={isActivePr(pr.number)}
                  onNavigate={onNavigate}
                  onPrefetch={() =>
                    prefetchPrReview(queryClient, runners, repoId, pr.number)
                  }
                  onRename={() =>
                    setRenaming({ number: pr.number, title: pr.title })
                  }
                />
              ))}
            </AnimatePresence>
            {showMore}
          </>
        )}
      </SharedLayoutNav>
    </RepoSectionGroup>
  );
}
