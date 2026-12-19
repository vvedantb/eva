import { useState } from "react";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useAction } from "convex/react";
import type { Id } from "@eva/backend";
import { api } from "@eva/backend";
import { Button, Spinner } from "@vvedantb/ui";
import { AnimatePresence } from "motion/react";
import { prErrorMessage, prefetchPrReview } from "@/lib/prReviewQueries";
import type { PullRequestListState } from "@/lib/search-params";
import {
  repoBasePaths,
  repoSubPathMatches,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import {
  githubRepoLabel,
  githubRepoPrimaryApp,
  groupByGithubRepo,
  type RepoWithLogo,
} from "@/lib/utils/repoGrouping";
import { PrRenameDialog } from "@/lib/components/sidebar/_components/PrRenameDialog";
import { ReviewsSidebarRow } from "@/lib/components/sidebar/_components/ReviewsSidebarRow";
import { SharedLayoutNav } from "@/lib/components/sidebar/SharedLayoutNav";

type Renaming = {
  repoId: Id<"githubRepos">;
  number: number;
  title: string;
};

/**
 * Every GitHub repo's pull requests in one list, most recently updated
 * first. Apps of one monorepo share their PRs, so each GitHub repo is loaded
 * once and its rows show the repo's primary app.
 */
export function ReviewsSidebarList({
  repos,
  pathname,
  listState,
  onNavigate,
}: {
  repos: RepoWithLogo[];
  pathname: string;
  listState: PullRequestListState;
  onNavigate?: () => void;
}) {
  const listPullRequests = useAction(api.github.listPullRequests);
  const runners = {
    diff: useAction(api.github.getPrDiff),
    overview: useAction(api.github.getPullRequestOverview),
    header: useAction(api.github.getPullRequestHeader),
  };
  const queryClient = useQueryClient();
  const [renaming, setRenaming] = useState<Renaming | null>(null);

  const groups = groupByGithubRepo(repos).map((apps) => ({
    apps,
    primary: githubRepoPrimaryApp(apps),
    label: githubRepoLabel(apps),
  }));
  const queries = useQueries({
    queries: groups.map(({ primary }) => ({
      queryKey: ["pr", "list", primary._id, listState],
      queryFn: () => listPullRequests({ repoId: primary._id, state: listState }),
    })),
  });

  const renameDialog = (
    <PrRenameDialog
      repoId={renaming?.repoId ?? groups[0].primary._id}
      pr={renaming}
      onClose={() => setRenaming(null)}
    />
  );

  if (queries.some((query) => query.isPending)) {
    return (
      <div className="flex items-center justify-center py-3">
        <Spinner size="sm" />
      </div>
    );
  }

  const failed = queries.filter((query) => query.data === undefined);
  const rows = groups
    .flatMap((group, index) =>
      (queries[index].data ?? []).map((pr) => ({ ...group, pr })),
    )
    .toSorted(
      (a, b) =>
        new Date(b.pr.updatedAt).getTime() - new Date(a.pr.updatedAt).getTime(),
    );

  return (
    <>
      {failed.length > 0 ? (
        <div className="space-y-2 px-2.5 py-3 text-center">
          <p className="text-xs text-destructive">
            {prErrorMessage(failed[0].error, "Couldn't load pull requests")}
          </p>
          <Button
            size="sm"
            variant="secondary"
            disabled={failed.some((query) => query.isFetching)}
            onClick={() => {
              for (const query of failed) void query.refetch();
            }}
          >
            Retry
          </Button>
        </div>
      ) : null}
      {rows.length === 0 && failed.length === 0 ? (
        <p className="px-2.5 py-8 text-center text-xs font-medium text-foreground">
          No {listState === "all" ? "" : `${listState} `}pull requests
        </p>
      ) : (
        <SharedLayoutNav layoutId="reviews-sidebar-nav" className="space-y-0.5">
          <AnimatePresence initial={false}>
            {rows.map(({ apps, primary, label, pr }) => (
              <ReviewsSidebarRow
                key={`${primary._id}-${pr.number}`}
                pr={pr}
                app={primary}
                appLabel={label}
                href={`${repoBasePaths(primary)[0]}/reviews/${pr.number}/summary`}
                githubUrl={pr.htmlUrl}
                isActive={apps.some((app) =>
                  repoSubPathMatches(app, pathname, `/reviews/${pr.number}`),
                )}
                onNavigate={onNavigate}
                onPrefetch={() =>
                  prefetchPrReview(queryClient, runners, primary._id, pr.number)
                }
                onRename={() =>
                  setRenaming({
                    repoId: primary._id,
                    number: pr.number,
                    title: pr.title,
                  })
                }
              />
            ))}
          </AnimatePresence>
        </SharedLayoutNav>
      )}
      {renameDialog}
    </>
  );
}
