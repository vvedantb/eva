import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  CenteredSpinner,
  SettingsSection,
  SettingsEmptyState,
  ListEnter,
} from "@vvedantb/ui";
import { IconFileOff } from "@tabler/icons-react";
import { groupLogsByType, logTotals, parseResultEvent } from "../_utils";
import { LogsPeriodSummary } from "./LogsPeriodSummary";
import { LogEntryGroup } from "./LogEntryGroup";
import { ProjectSpendingGroup } from "./ProjectSpendingGroup";

interface LedgerViewProps {
  repoIds: Id<"githubRepos">[];
  startTime: number | undefined;
  title: string;
  query: string;
}

/**
 * The By type tab: every completion in the range (`logs.list`), grouped by
 * entity type. Its totals must match the Usage tab for the same range.
 */
export function TypeLedgerView({
  repoIds,
  startTime,
  title,
  query,
}: LedgerViewProps) {
  const logs = useQuery(api.logs.list, { repoIds, startTime });

  if (logs === undefined) return <CenteredSpinner label="Loading logs" />;

  const filtered = query
    ? logs.filter((log) => log.entityTitle.toLowerCase().includes(query))
    : logs;

  if (filtered.length === 0) {
    return (
      <LedgerEmpty
        title={title}
        empty="No completions logged"
        description="Nothing ran in this range. Widen it or clear search."
      />
    );
  }

  return (
    <>
      <LogsPeriodSummary title={title} totals={logTotals(filtered)} />
      {groupLogsByType(filtered).map((group, index) => (
        <ListEnter key={group.type} index={index}>
          <LogEntryGroup
            type={group.type}
            logs={group.logs}
            total={group.total}
          />
        </ListEnter>
      ))}
    </>
  );
}

/** The By project tab: completions billed to a project, spend first. */
export function ProjectLedgerView({
  repoIds,
  startTime,
  title,
  query,
}: LedgerViewProps) {
  const projectLogs = useQuery(api.logs.listByProject, { repoIds, startTime });

  if (projectLogs === undefined) {
    return <CenteredSpinner label="Loading logs" />;
  }

  const groups = projectLogs
    .flatMap((group) => {
      const filtered = query
        ? group.logs.filter(
            (log) =>
              log.entityTitle.toLowerCase().includes(query) ||
              group.projectTitle.toLowerCase().includes(query),
          )
        : group.logs;
      if (filtered.length === 0) return [];
      let totalCost = 0;
      for (const log of filtered) {
        totalCost += parseResultEvent(log.rawResultEvent).costUsd;
      }
      return [{ ...group, logs: filtered, totalCost }];
    })
    .sort((a, b) => b.totalCost - a.totalCost);

  if (groups.length === 0) {
    return (
      <LedgerEmpty
        title={title}
        empty="No project spending"
        description="Nothing was billed to a project in this range."
      />
    );
  }

  return (
    <>
      <LogsPeriodSummary
        title={title}
        totals={logTotals(groups.flatMap((group) => group.logs))}
      />
      {groups.map((group, index) => (
        <ListEnter key={group.projectId} index={index}>
          <ProjectSpendingGroup
            projectTitle={group.projectTitle}
            logs={group.logs}
            totalCost={group.totalCost}
          />
        </ListEnter>
      ))}
    </>
  );
}

function LedgerEmpty({
  title,
  empty,
  description,
}: {
  title: string;
  empty: string;
  description: string;
}) {
  return (
    <SettingsSection title={title} bodyVariant="list">
      <SettingsEmptyState
        icon={IconFileOff}
        title={empty}
        description={description}
      />
    </SettingsSection>
  );
}
