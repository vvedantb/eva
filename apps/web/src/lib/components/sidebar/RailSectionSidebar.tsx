import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { useQueryState } from "nuqs";
import { CenteredSpinner } from "@vvedantb/ui";
import { DocsRepoGroup } from "@/lib/components/sidebar/DocsRepoGroup";
import { ReviewsRepoGroup } from "@/lib/components/sidebar/ReviewsRepoGroup";
import { TestingArenaRepoGroup } from "@/lib/components/sidebar/TestingArenaRepoGroup";
import { ReviewsListStateTabs } from "@/lib/components/sidebar/_components/ReviewsListStateTabs";
import { useSidebarAppGroupOpen } from "@/lib/components/sidebar/useSidebarAppGroupOpen";
import { railSectionLabel } from "@/lib/components/sidebar/railSections";
import type { RailSection } from "@/lib/components/sidebar/sidebarPanelState";
import { pullRequestListStateParser } from "@/lib/search-params";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

function groupByGithubRepo(repos: RepoWithLogo[]): RepoWithLogo[][] {
  const groups = new Map<string, RepoWithLogo[]>();
  for (const repo of repos) {
    const key = `${repo.owner}/${repo.name}`;
    groups.set(key, [...(groups.get(key) ?? []), repo]);
  }
  return [...groups.values()];
}

interface RailSectionSidebarProps {
  section: RailSection;
  pathname: string;
  onNavigate?: () => void;
}

/**
 * Cross-repo list for a rail section (Documents, Reviews, Testing Arena):
 * every app as a collapsible group, like the Sessions sidebar. The app in the
 * URL starts open (the first app on the landing page); the rest remember what
 * the user chose.
 */
export function RailSectionSidebar({
  section,
  pathname,
  onNavigate,
}: RailSectionSidebarProps) {
  const repos = useQuery(api.githubRepos.list, {});
  const onLanding = pathname === `/${section}`;
  const { isGroupOpen, setGroupOpen } = useSidebarAppGroupOpen(pathname, {
    storageKey: `eva:${section}-app-groups-open:v1`,
    sectionSegment: `/${section}`,
    repos,
    defaultOpenId: onLanding ? repos?.[0]?._id : undefined,
  });
  const [listState, setListState] = useQueryState(
    "prState",
    pullRequestListStateParser,
  );

  if (repos === undefined) {
    return (
      <CenteredSpinner
        label={`Loading ${railSectionLabel(section).toLowerCase()}`}
        className="min-h-48"
      />
    );
  }
  if (repos.length === 0) {
    return (
      <div className="px-3 py-8 text-center">
        <p className="text-sm font-medium text-foreground">No apps yet</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Connect a codebase from Home.
        </p>
      </div>
    );
  }

  return (
    <div className="flex-1">
      {section === "reviews" ? (
        <div className="pb-2 pt-1">
          <ReviewsListStateTabs
            state={listState}
            onChange={(next) => {
              void setListState(next);
            }}
          />
        </div>
      ) : null}
      <div className="space-y-2">
        {section === "reviews"
          ? groupByGithubRepo(repos).map((apps) => (
              <ReviewsRepoGroup
                key={apps[0]._id}
                apps={apps}
                pathname={pathname}
                onNavigate={onNavigate}
                listState={listState}
                open={apps.some(isGroupOpen)}
                onOpenChange={(open) => {
                  for (const app of apps) setGroupOpen(app._id, open);
                }}
              />
            ))
          : repos.map((repo) => {
              const groupProps = {
                repo,
                pathname,
                onNavigate,
                open: isGroupOpen(repo),
                onOpenChange: (open: boolean) => setGroupOpen(repo._id, open),
              };
              return section === "docs" ? (
                <DocsRepoGroup key={repo._id} {...groupProps} />
              ) : (
                <TestingArenaRepoGroup key={repo._id} {...groupProps} />
              );
            })}
      </div>
    </div>
  );
}
