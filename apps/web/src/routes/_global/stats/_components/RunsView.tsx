import { useQueryState } from "nuqs";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  pickRunGroup,
  runGroupSections,
  RUNS_PAGE_SIZE,
  useRunsPage,
  type RunGroupEntry,
} from "@eva/shared/runsPage";
import {
  Button,
  CenteredSpinner,
  SettingsEmptyState,
  SettingsSection,
} from "@vvedantb/ui";
import { IconFileOff } from "@tabler/icons-react";
import { runGroupParser } from "@/lib/search-params";
import {
  SharedLayoutNav,
  SharedLayoutNavSurface,
  sidebarNavLinkClassCompact,
  sidebarSectionLabelClass,
} from "@/lib/components/sidebar/SharedLayoutNav";
import { formatCost } from "../_utils";
import { LogsPeriodSummary } from "./LogsPeriodSummary";
import { LogCompletionRow } from "./LogCompletionRow";

interface RunsViewProps {
  repoIds: Id<"githubRepos">[];
  startTime: number | undefined;
  title: string;
  query: string;
}

/**
 * The Runs tab: the period's spend, a sidebar of groups (one per project,
 * then one per type outside a project) from `logs.runGroups`, and the picked
 * group's runs a page at a time from `logs.runsPage`.
 */
export function RunsView({ repoIds, startTime, title, query }: RunsViewProps) {
  const [groupKey, setGroupKey] = useQueryState("group", runGroupParser);
  const groups = useQuery(api.logs.runGroups, { repoIds, startTime });

  if (groups === undefined) return <CenteredSpinner label="Loading runs" />;

  if (groups.totals.completions === 0) {
    return (
      <SettingsSection title={title} bodyVariant="list">
        <SettingsEmptyState
          icon={IconFileOff}
          title="No runs"
          description="Nothing ran in this range. Widen it to see runs."
        />
      </SettingsSection>
    );
  }

  const sections = runGroupSections(groups);
  const selected = pickRunGroup(
    sections.flatMap((section) => section.entries),
    groupKey,
  );

  return (
    <>
      <LogsPeriodSummary
        title={title}
        totals={{
          totalCost: groups.totals.costUsd,
          totalDuration: groups.totals.durationMs,
          totalInput: groups.totals.inputTokens,
          totalOutput: groups.totals.outputTokens,
        }}
      />
      <div className="grid grid-cols-1 gap-6 md:h-[calc(100dvh-8rem)] md:min-h-96 md:grid-cols-[15rem_minmax(0,1fr)]">
        <SharedLayoutNav
          layoutId="runs-nav"
          className="space-y-4 md:min-h-0 md:overflow-y-auto"
        >
          {sections.map((section) => (
            <div key={section.title}>
              <p className={sidebarSectionLabelClass}>{section.title}</p>
              <div className="space-y-1">
                {section.entries.map((entry) => {
                  const isActive = entry.key === selected?.key;
                  return (
                    <SharedLayoutNavSurface
                      key={entry.key}
                      itemId={entry.key}
                      isActive={isActive}
                    >
                      {/* design-check-ignore-next-line — a sidebar nav row styled by sidebarNavLinkClassCompact; Button would force control styling */}
                      <button
                        type="button"
                        onClick={() => void setGroupKey(entry.key)}
                        className={sidebarNavLinkClassCompact(isActive)}
                      >
                        <span className="min-w-0 flex-1 truncate text-left">
                          {entry.title}
                        </span>
                        <span className="tabular-nums text-muted-foreground">
                          {formatCost(entry.costUsd)}
                        </span>
                      </button>
                    </SharedLayoutNavSurface>
                  );
                })}
              </div>
            </div>
          ))}
        </SharedLayoutNav>
        {selected ? (
          <RunGroupPanel
            key={selected.key}
            repoIds={repoIds}
            startTime={startTime}
            group={selected}
            query={query}
          />
        ) : null}
      </div>
    </>
  );
}

function RunGroupPanel({
  repoIds,
  startTime,
  group,
  query,
}: {
  repoIds: Id<"githubRepos">[];
  startTime: number | undefined;
  group: RunGroupEntry;
  query: string;
}) {
  const { results, status, loadMore } = useRunsPage({
    repoIds,
    startTime,
    group: group.ref,
    search: query,
  });

  return (
    <div className="flex min-w-0 flex-col gap-4 md:min-h-0 md:overflow-y-auto">
      <SettingsSection
        title={group.title}
        description={
          group.completions === 1
            ? "1 completion"
            : `${group.completions.toLocaleString("en-GB")} completions`
        }
        action={
          <span className="text-sm tabular-nums text-muted-foreground">
            {formatCost(group.costUsd)}
          </span>
        }
        bodyVariant="list"
      >
        {status === "LoadingFirstPage" ? (
          <CenteredSpinner label="Loading runs" />
        ) : results.length === 0 ? (
          <SettingsEmptyState
            icon={IconFileOff}
            title="No matching runs"
            description="Clear search to see every run in this group."
          />
        ) : (
          results.map((log) => (
            <LogCompletionRow
              key={log._id}
              log={log}
              showType={group.ref.kind === "project"}
            />
          ))
        )}
      </SettingsSection>
      {status === "CanLoadMore" || status === "LoadingMore" ? (
        <Button
          variant="secondary"
          size="sm"
          className="self-center"
          disabled={status === "LoadingMore"}
          onClick={() => loadMore(RUNS_PAGE_SIZE)}
        >
          {status === "LoadingMore" ? "Loading" : "Show more"}
        </Button>
      ) : null}
    </div>
  );
}
