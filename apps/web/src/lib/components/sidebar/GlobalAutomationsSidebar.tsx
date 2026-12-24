import { useQueries, useQuery } from "convex-helpers/react/cache/hooks";
import { Link } from "@tanstack/react-router";
import { IconSparkles } from "@tabler/icons-react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@eva/backend";
import { CenteredSpinner, cn } from "@vvedantb/ui";
import { AnimatePresence, m } from "motion/react";
import { AppLogo } from "@/lib/components/AppLogo";
import { perRepoQueries } from "@/lib/components/sidebar/_utils/perRepoQueries";
import {
  automationMatchesPath,
  automationsHubHref,
  isAutomationsHubPath,
} from "@/lib/components/sidebar/_utils/repoAutomationPaths";
import {
  repoBasePaths,
  repoSubPathMatches,
} from "@/lib/components/sidebar/_utils/repoSessionPaths";
import { SESSIONS_LEADING_SLOT } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import { sortSessionsForSidebar } from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";
import { sidebarRowPresence } from "@/lib/components/sidebar/_utils/sidebarRowPresence";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { SidebarListHoverCard } from "@/lib/components/sidebar/SidebarListHoverCard";
import { sidebarTextPreview } from "@/lib/components/sidebar/sidebarTextPreview";
import { useAutomationsSidebarSettings } from "@/lib/components/sidebar/useAutomationsSidebarSettings";
import { useAppFilter } from "@/lib/hooks/useAppFilter";
import { useLastPickedApp } from "@/lib/hooks/useLastPickedApp";
import { entityPathSegment } from "@/lib/numId";
import { repoDisplayLabel, type RepoWithLogo } from "@/lib/utils/repoGrouping";

type AutomationListItem = FunctionReturnType<
  typeof api.automations.list
>[number];
type AutomationWithApp = AutomationListItem & { app: RepoWithLogo };

interface GlobalAutomationsSidebarProps {
  pathname: string;
  onNavigate?: () => void;
}

/**
 * The Automations Hub, then every app's automations in one list (sorted by the
 * options menu's Sort automations), each row led by its app's logo. A paused
 * automation's title is dimmed.
 */
export function GlobalAutomationsSidebar({
  pathname,
  onNavigate,
}: GlobalAutomationsSidebarProps) {
  const repos = useQuery(api.githubRepos.list, {});

  if (repos === undefined) {
    return <CenteredSpinner label="Loading automations" className="min-h-48" />;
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
    <SharedLayoutNav layoutId="global-automations" className="space-y-0.5">
      <AutomationsHubRow
        repos={repos}
        pathname={pathname}
        onNavigate={onNavigate}
      />
      <AutomationRows
        repos={repos}
        pathname={pathname}
        onNavigate={onNavigate}
      />
    </SharedLayoutNav>
  );
}

interface RowsProps extends GlobalAutomationsSidebarProps {
  repos: RepoWithLogo[];
}

function AutomationsHubRow({ repos, pathname, onNavigate }: RowsProps) {
  const lastPicked = useLastPickedApp();
  const appFilter = useAppFilter(repos);
  const app =
    repos.find((repo) => repoSubPathMatches(repo, pathname, "/automations")) ??
    repos.find((repo) => repo._id === lastPicked.appId) ??
    appFilter.selected ??
    repos[0];
  const isSelected = isAutomationsHubPath(app, pathname);
  return (
    <SharedLayoutNavSurface itemId="automations-hub" isActive={isSelected}>
      <Link
        to={automationsHubHref(app)}
        onClick={onNavigate}
        aria-current={isSelected ? "page" : undefined}
        className={sidebarNavLinkClass(isSelected)}
      >
        <span className={SESSIONS_LEADING_SLOT}>
          <IconSparkles size={14} />
        </span>
        <span className="min-w-0 flex-1 truncate">Automations Hub</span>
      </Link>
    </SharedLayoutNavSurface>
  );
}

function AutomationRows({ repos, pathname, onNavigate }: RowsProps) {
  const { settings } = useAutomationsSidebarSettings();
  const byRepoId = useQueries(perRepoQueries(repos, api.automations.list));

  if (repos.some((repo) => byRepoId[repo._id] === undefined)) {
    return <CenteredSpinner label="Loading automations" className="min-h-48" />;
  }

  const repoById = new Map(repos.map((repo) => [repo._id, repo]));
  const seen = new Set<string>();
  const rows: AutomationWithApp[] = [];
  for (const repo of repos) {
    const result = byRepoId[repo._id];
    if (result === undefined || result instanceof Error) continue;
    for (const automation of result) {
      if (seen.has(automation._id)) continue;
      seen.add(automation._id);
      rows.push({ ...automation, app: repoById.get(automation.repoId) ?? repo });
    }
  }
  const sorted = sortSessionsForSidebar(rows, settings.automationSortOrder);

  if (sorted.length === 0) {
    return (
      <p className="px-3 py-8 text-center text-xs font-medium text-foreground">
        No automations yet
      </p>
    );
  }

  return (
    <AnimatePresence initial={false}>
      {sorted.map((automation) => {
        const segment = entityPathSegment(automation);
        if (!segment) return null;
        const { app } = automation;
        const isSelected = automationMatchesPath(app, segment, pathname);
        const href: string = `${repoBasePaths(app)[0]}/automations/${segment}`;
        return (
          <m.div key={automation._id} {...sidebarRowPresence}>
            <SharedLayoutNavSurface
              itemId={automation._id}
              isActive={isSelected}
              className="group"
            >
              <SidebarListHoverCard
                title={automation.title}
                preview={sidebarTextPreview(automation.description)}
                createdAt={automation.createdAt}
                userId={automation.createdBy}
              >
                <Link
                  to={href}
                  onClick={onNavigate}
                  className={sidebarNavLinkClass(isSelected)}
                >
                  <span
                    className={SESSIONS_LEADING_SLOT}
                    title={repoDisplayLabel(app)}
                  >
                    <AppLogo repo={app} size={14} />
                  </span>
                  <span
                    className={cn(
                      "min-w-0 flex-1 truncate",
                      !automation.enabled && "text-muted-foreground",
                    )}
                  >
                    {automation.title}
                  </span>
                  {automation.systemKey !== undefined && (
                    <span className="shrink-0 rounded-full bg-surface-secondary px-1.5 text-3xs text-muted-foreground">
                      System
                    </span>
                  )}
                </Link>
              </SidebarListHoverCard>
            </SharedLayoutNavSurface>
          </m.div>
        );
      })}
    </AnimatePresence>
  );
}
