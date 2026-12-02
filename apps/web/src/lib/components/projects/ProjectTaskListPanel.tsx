import type { Id } from "@eva/backend";
import { api } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";
import {
  PROJECT_TASK_DISPLAY_STATUSES,
  PROJECT_TASK_DISPLAY_STATUS_LABELS,
  projectTaskPullRequests,
  projectTaskStatusSections,
  projectTaskSummaryLine,
  type ProjectTaskNotes,
  type ProjectTaskView,
} from "@eva/shared/projectView";
import type { ProjectTaskLayout } from "@/lib/search-params";
import { useState } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { Virtuoso } from "react-virtuoso";
import { useRepo } from "@/lib/contexts/RepoContext";
import {
  Accordion,
  AccordionItem,
  AccordionTrigger,
  AccordionContent,
  ListEnter,
  useFirstPaintGate,
} from "@vvedantb/ui";
import { IconChevronRight } from "@tabler/icons-react";
import type { RepoAppMarkRepo } from "@/lib/components/RepoLogo";
import { ProjectTaskRow } from "./_components/ProjectTaskRow";
import { ProjectTaskPrRow } from "./_components/ProjectTaskPrRow";
import {
  useProjectTaskNotes,
  type ProjectTaskListRow,
} from "./useProjectStatus";

type Task = ProjectTaskListRow;
type ViewedTask = { row: Task; view: ProjectTaskView };

const NO_OPEN_TASKS: ReadonlySet<string> = new Set();

const PULL_REQUESTS = "pull_requests";

interface RowContext {
  onSelectTask: (id: Id<"agentTasks">) => void;
  openTaskIds: ReadonlySet<string>;
  failedTaskIds: ReadonlySet<string>;
  notesByTask: ReadonlyMap<string, ProjectTaskNotes>;
  basePath: string;
  homeRepoId: Id<"githubRepos">;
  reposById: ReadonlyMap<string, RepoAppMarkRepo>;
  numIdOf: (taskId: string) => number | undefined;
  readOnly: boolean;
}

function ProjectTaskRowFor({
  task: { row, view },
  context,
}: {
  task: ViewedTask;
  context: RowContext;
}) {
  const otherRepo =
    row.repoId !== undefined && row.repoId !== context.homeRepoId
      ? context.reposById.get(row.repoId)
      : undefined;
  return (
    <ProjectTaskRow
      task={row}
      view={view}
      open={context.openTaskIds.has(row._id)}
      line={projectTaskSummaryLine(row, view, {
        open: context.openTaskIds.has(row._id),
        notes: context.notesByTask.get(row._id),
        failed: context.failedTaskIds.has(row._id),
        otherRepoLabel: otherRepo ? repoDisplayLabel(otherRepo) : undefined,
        numIdOf: context.numIdOf,
      })}
      onSelectTask={context.onSelectTask}
      basePath={context.basePath}
      readOnly={context.readOnly}
    />
  );
}

function GroupHeader({ label, count }: { label: string; count: number }) {
  return (
    <div className="flex items-center gap-1 rounded-control bg-surface-secondary/60 pr-1">
      <AccordionTrigger
        classes={{
          header: "flex min-w-0 flex-1",
          trigger:
            "group/section flex flex-1 items-center gap-1.5 px-2 py-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground",
        }}
        icon={
          <IconChevronRight
            size={12}
            aria-hidden
            className="shrink-0 transition-transform duration-150 group-data-[state=open]/section:rotate-90"
          />
        }
      >
        <span>{label}</span>
        <span className="tabular-nums text-muted-foreground/60">{count}</span>
      </AccordionTrigger>
    </div>
  );
}

/**
 * One board column: the status header and its own scrolling, virtualised
 * rows. Empty columns stay, so the board keeps its shape.
 */
function BoardColumn({
  status,
  tasks,
  context,
  firstPaint,
}: {
  status: (typeof PROJECT_TASK_DISPLAY_STATUSES)[number];
  tasks: ViewedTask[];
  context: RowContext;
  firstPaint: boolean;
}) {
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
  return (
    <section
      aria-label={PROJECT_TASK_DISPLAY_STATUS_LABELS[status]}
      className="flex w-64 shrink-0 snap-start flex-col rounded-surface bg-surface-secondary/40"
    >
      <h3 className="flex shrink-0 items-center gap-1.5 px-3 pt-2 pb-1 text-xs text-muted-foreground">
        <span>{PROJECT_TASK_DISPLAY_STATUS_LABELS[status]}</span>
        <span className="tabular-nums text-muted-foreground/60">
          {tasks.length}
        </span>
      </h3>
      <div
        ref={(node) => {
          setScrollParent(node);
        }}
        className="min-h-0 flex-1 overflow-y-auto scrollbar scroll-fade px-1 pb-1"
      >
        {scrollParent ? (
          <Virtuoso
            customScrollParent={scrollParent}
            totalCount={tasks.length}
            overscan={200}
            itemContent={(index) => (
              <ListEnter index={index} firstPaint={firstPaint}>
                <ProjectTaskRowFor task={tasks[index]} context={context} />
              </ListEnter>
            )}
          />
        ) : null}
      </div>
    </section>
  );
}

interface ProjectTaskListPanelProps {
  projectId: Id<"projects">;
  layout: ProjectTaskLayout;
  tasks: Task[];
  archivedTasks: Task[];
  readOnly: boolean;
  failedTaskIds: ReadonlySet<string>;
  onSelectTask: (id: Id<"agentTasks">) => void;
  openTaskIds?: ReadonlySet<string>;
  homeRepoId: Id<"githubRepos">;
}

/**
 * The project's tasks grouped Needs you, Working, Idle, Archived
 * (`projectTaskStatusSections`). `list`: flat rows under muted group
 * headers, then the tasks' Pull requests; Archived starts closed. `board`:
 * one column per status, side by side, scrolling sideways in the rail.
 */
export function ProjectTaskListPanel({
  projectId,
  layout,
  tasks,
  archivedTasks,
  readOnly,
  failedTaskIds,
  onSelectTask,
  openTaskIds = NO_OPEN_TASKS,
  homeRepoId,
}: ProjectTaskListPanelProps) {
  const { basePath } = useRepo();
  const firstPaint = useFirstPaintGate();
  const [toggled, setToggled] = useState<ReadonlySet<string>>(new Set());
  const [scrollParent, setScrollParent] = useState<HTMLDivElement | null>(null);
  const repos = useQuery(api.githubRepos.list, {});
  const reposById = new Map<string, RepoAppMarkRepo>(
    (repos ?? []).map((repo) => [repo._id, repo]),
  );

  const notesByTask = useProjectTaskNotes(projectId);
  const numIdById = new Map(
    [...tasks, ...archivedTasks].map((task) => [String(task._id), task.numId]),
  );
  const sections = projectTaskStatusSections(
    tasks,
    failedTaskIds,
    archivedTasks,
  );
  const pullRequests = projectTaskPullRequests(tasks);

  const groups = [
    ...sections.map((section) => ({
      key: section.status,
      defaultOpen: section.defaultOpen,
    })),
    ...(pullRequests.length > 0
      ? [{ key: PULL_REQUESTS, defaultOpen: true }]
      : []),
  ];
  const expandedKeys = groups
    .filter((group) => group.defaultOpen !== toggled.has(group.key))
    .map((group) => group.key);
  const setExpandedKeys = (keys: string[]) => {
    const open = new Set(keys);
    setToggled(
      new Set(
        groups
          .filter((group) => group.defaultOpen !== open.has(group.key))
          .map((group) => group.key),
      ),
    );
  };

  if (sections.length === 0) {
    return <p className="px-5 py-2 text-sm text-muted-foreground">No tasks</p>;
  }

  const context: RowContext = {
    onSelectTask,
    openTaskIds,
    failedTaskIds,
    notesByTask,
    basePath,
    homeRepoId,
    reposById,
    numIdOf: (taskId) => numIdById.get(taskId),
    readOnly,
  };

  if (layout === "board") {
    return (
      <div className="flex h-full min-h-0 snap-x gap-2 overflow-x-auto scrollbar scroll-fade-x px-3 pb-3">
        {PROJECT_TASK_DISPLAY_STATUSES.map((status) => (
          <BoardColumn
            key={status}
            status={status}
            tasks={
              sections.find((section) => section.status === status)?.tasks ??
              []
            }
            context={context}
            firstPaint={firstPaint.current}
          />
        ))}
      </div>
    );
  }

  return (
    <div
      ref={(node) => {
        setScrollParent(node);
      }}
      className="h-full overflow-y-auto scrollbar scroll-fade"
    >
      <Accordion
        type="multiple"
        className="px-3 pb-3"
        value={expandedKeys}
        onValueChange={setExpandedKeys}
      >
        {sections.map(({ status, tasks: sectionTasks }) => (
          <AccordionItem key={status} value={status} className="not-first:mt-2">
            <GroupHeader
              label={PROJECT_TASK_DISPLAY_STATUS_LABELS[status]}
              count={sectionTasks.length}
            />
            <AccordionContent className="pt-1 pb-0">
              {scrollParent ? (
                <Virtuoso
                  customScrollParent={scrollParent}
                  totalCount={sectionTasks.length}
                  overscan={200}
                  itemContent={(index) => (
                    <ListEnter index={index} firstPaint={firstPaint.current}>
                      <ProjectTaskRowFor
                        task={sectionTasks[index]}
                        context={context}
                      />
                    </ListEnter>
                  )}
                />
              ) : null}
            </AccordionContent>
          </AccordionItem>
        ))}
        {pullRequests.length > 0 ? (
          <AccordionItem value={PULL_REQUESTS} className="not-first:mt-2">
            <GroupHeader label="Pull requests" count={pullRequests.length} />
            <AccordionContent className="pt-1 pb-0">
              {pullRequests.map((task) => (
                <ProjectTaskPrRow
                  key={`${task._id}:${task.prUrl}`}
                  task={task}
                />
              ))}
            </AccordionContent>
          </AccordionItem>
        ) : null}
      </Accordion>
    </div>
  );
}
