import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import {
  CenteredSpinner,
  ListEnter,
  SettingsEmptyState,
  SettingsSection,
} from "@vvedantb/ui";
import { IconFileOff } from "@tabler/icons-react";
import {
  formatCost,
  groupRuns,
  logTotals,
  type LogCostFields,
  type RunGroup,
} from "../_utils";
import { LogsPeriodSummary } from "./LogsPeriodSummary";
import { LogCompletionRow } from "./LogCompletionRow";

interface RunsViewProps {
  repoIds: Id<"githubRepos">[];
  startTime: number | undefined;
  title: string;
  query: string;
}

/**
 * The Runs tab: every completion in the range (`logs.list`) in two sections,
 * one group per project, then one group per type for runs outside a project.
 * Its total must match the Usage tab for the same apps and range.
 */
export function RunsView({ repoIds, startTime, title, query }: RunsViewProps) {
  const result = useQuery(api.logs.list, { repoIds, startTime });

  if (result === undefined) return <CenteredSpinner label="Loading runs" />;

  const projectTitles = new Map(
    result.projects.map((project) => [String(project._id), project.title]),
  );
  const projectTitle = (projectId: string) =>
    projectTitles.get(projectId) ?? "Deleted project";
  const logs = query
    ? result.logs.filter(
        (log) =>
          log.entityTitle.toLowerCase().includes(query) ||
          (log.projectId !== undefined &&
            projectTitle(log.projectId).toLowerCase().includes(query)),
      )
    : result.logs;

  if (logs.length === 0) {
    return (
      <SettingsSection title={title} bodyVariant="list">
        <SettingsEmptyState
          icon={IconFileOff}
          title="No runs"
          description="Nothing ran in this range. Widen it or clear search."
        />
      </SettingsSection>
    );
  }

  const { projects, other } = groupRuns(logs, projectTitle);

  return (
    <>
      <LogsPeriodSummary title={title} totals={logTotals(logs)} />
      <RunsSection title="Projects" groups={projects} showType />
      <RunsSection title="Not in a project" groups={other} showType={false} />
    </>
  );
}

type Run = LogCostFields & {
  _id: string;
  entityTitle: string;
  createdAt: number;
  rawResultEvent?: string;
};

function RunsSection({
  title,
  groups,
  showType,
}: {
  title: string;
  groups: RunGroup<Run>[];
  showType: boolean;
}) {
  if (groups.length === 0) return null;
  const total = groups.reduce((sum, group) => sum + group.total, 0);
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-baseline justify-between gap-4 px-4">
        <h3 className="text-base font-medium text-foreground">{title}</h3>
        <span className="text-sm tabular-nums text-muted-foreground">
          {formatCost(total)}
        </span>
      </div>
      {groups.map((group, index) => (
        <ListEnter key={group.key} index={index}>
          <SettingsSection
            title={group.title}
            description={
              group.logs.length === 1
                ? "1 completion"
                : `${group.logs.length} completions`
            }
            action={
              <span className="text-sm tabular-nums text-muted-foreground">
                {formatCost(group.total)}
              </span>
            }
            bodyVariant="list"
          >
            {group.logs.map((log, rowIndex) => (
              <ListEnter key={log._id} index={rowIndex} fast>
                <LogCompletionRow
                  title={log.entityTitle}
                  createdAt={log.createdAt}
                  rawResultEvent={log.rawResultEvent}
                  entityType={showType ? log.entityType : undefined}
                />
              </ListEnter>
            ))}
          </SettingsSection>
        </ListEnter>
      ))}
    </section>
  );
}
