import { api, type Id } from "@eva/backend";
import type { useQuery as convexUseQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import type { ProjectStatus } from "./projectStatus";
import {
  projectEstimateBar,
  projectLedgerHistory,
  projectLedgerTasks,
} from "./projectLedger";
import {
  projectStatusFromRows,
  projectTaskView,
  projectTaskNotesByTask,
  type ProjectListStatus,
  type ProjectTaskNotes,
} from "./projectView";

export type ProjectTaskListRow = FunctionReturnType<
  typeof api.sessions.listByProject
>[number];

export function projectStatusHooks(useQuery: typeof convexUseQuery) {
  function useFailedTaskIds(
    repoId: Id<"githubRepos">,
    rows: ReadonlyArray<ProjectTaskListRow> | undefined,
  ): ReadonlySet<string> | undefined {
    const sessionIds = (rows ?? [])
      .filter(row => !row.locked && (!row.facts || projectTaskView(row, false).displayStatus === "working"))
      .map((row) => row._id);
    const failed = useQuery(
      api.sessions.listFailedRunIds,
      sessionIds.length === 0 ? "skip" : { repoId, sessionIds },
    );
    if (rows && !sessionIds.length) return new Set<string>();
    return failed === undefined ? undefined : new Set<string>(failed);
  }

  function useProjectTaskStatus(
    projectId: Id<"projects">,
    repoId: Id<"githubRepos">,
  ) {
    const tasks = useQuery(api.sessions.listByProject, { projectId });
    const project = useQuery(api.projects.get, { id: projectId });
    const waitsOnPerson = useQuery(api.projects.waitsOnPerson, { id: projectId });
    const failedTaskIds = useFailedTaskIds(repoId, tasks);
    const status: ProjectStatus | undefined =
      tasks === undefined || project === undefined || waitsOnPerson === undefined
        ? undefined
        : projectStatusFromRows(
            tasks,
            failedTaskIds ?? new Set(),
            { completedAt: project?.completedAt, waitsOnPerson },
          );
    return { tasks, failedTaskIds: failedTaskIds ?? new Set<string>(), status };
  }

  function useProjectListStatuses(
    repoId: Id<"githubRepos">,
    archived = false,
  ): ReadonlyMap<string, ProjectListStatus> | undefined {
    const rows = useQuery(
      api.projects.listStatusesForRepo,
      archived ? { repoId, archived } : { repoId },
    );
    if (rows === undefined) return undefined;
    return new Map(rows.map((row) => [String(row.projectId), row]));
  }

  function useProjectTaskNotes(
    projectId: Id<"projects">,
  ): ReadonlyMap<string, ProjectTaskNotes> | undefined {
    const reports = useQuery(api.projects.listTaskReports, { projectId });
    return reports === undefined ? undefined : projectTaskNotesByTask(reports);
  }

  function useProjectLedger(
    projectId: Id<"projects">,
    repoId: Id<"githubRepos">,
    options: { showAll: boolean; now: number },
  ) {
    const ledger = useQuery(api.projects.getLedger, { projectId });
    const log = useQuery(api.chatLog.listForSource, {
      source: { kind: "project", projectId },
    });
    const archivedTasks = useQuery(api.sessions.listByProject, {
      projectId,
      archived: true,
    });
    const { tasks, failedTaskIds, status } = useProjectTaskStatus(
      projectId,
      repoId,
    );
    if (!ledger || !log || !archivedTasks || !tasks || !status) return undefined;
    return {
      bar: projectEstimateBar(ledger, ledger.estimates, options.now),
      history: projectLedgerHistory(
        {
          log,
          estimates: ledger.estimates,
          tasks: [...tasks, ...archivedTasks],
        },
        options.showAll,
      ),
      now: ledger.status,
      tasks: projectLedgerTasks(tasks, failedTaskIds),
      counts: status,
    };
  }

  return {
    useProjectTaskStatus,
    useProjectListStatuses,
    useProjectTaskNotes,
    useProjectLedger,
  };
}
