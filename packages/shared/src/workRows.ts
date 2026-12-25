import { api, type Id } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { usePerAppLists, usePerAppRows } from "./appFilter";
import { isSomeoneElsesPersonal } from "./boardAction";
import { filterProjectsOwnedBy, PROJECT_LIST_STAGES, projectListStage } from "./projectView";
import { filterSessionsStartedBy } from "./sessionList";
import type { WorkItem } from "./workList";

export type WorkApp = FunctionReturnType<typeof api.githubRepos.list>[number];
export type WorkSession = FunctionReturnType<typeof api.sessions.list>[number];
export type WorkProject = FunctionReturnType<typeof api.projects.list>[number];
export type WorkProjectStatus = FunctionReturnType<typeof api.projects.listStatusesForRepo>[number];

export type WorkRow = WorkItem<WorkSession, WorkProject, WorkProjectStatus, WorkApp>;
export type WorkSessionRow = Extract<WorkRow, { kind: "session" }>;
export type WorkProjectRow = Extract<WorkRow, { kind: "project" }>;

export type AppProjectRow = { project: WorkProject; status: WorkProjectStatus | undefined };

/** Every unarchived project of `repoIds` with its status. `undefined` until every app has loaded both. */
export function useAppProjectRows(repoIds: readonly Id<"githubRepos">[] | undefined): AppProjectRow[] | undefined {
  const projects = usePerAppRows<WorkProject>(api.projects.list, "projects", repoIds);
  const statuses = usePerAppRows<WorkProjectStatus>(api.projects.listStatusesForRepo, "project-statuses", repoIds);
  if (projects === undefined || statuses === undefined) return undefined;
  const statusById = new Map<string, WorkProjectStatus>(statuses.map((status) => [status.projectId, status]));
  return projects.map((project) => ({ project, status: statusById.get(project._id) }));
}

/**
 * Every open project and standalone session of `repos`, for the Work list:
 * only the viewer's own unless `showAll`, plus the viewer's personal To Do
 * sessions. Done work is left out, and a
 * project's sessions are not listed. `undefined` until every app has loaded,
 * so rows do not jump between sections while the project statuses arrive.
 */
export function useWorkRows(repos: readonly WorkApp[] | undefined, showAll: boolean): WorkRow[] | undefined {
  const repoIds = repos?.map((repo) => repo._id);
  const sessionLists = usePerAppLists<WorkSession>(api.sessions.list, "sessions", repoIds);
  const todoLists = usePerAppLists<WorkSession>(api.sessions.listTodo, "todo-sessions", repoIds);
  const projects = useAppProjectRows(repoIds);
  const viewerId = useQuery(api.auth.me, {});
  if (repos === undefined || sessionLists === undefined || todoLists === undefined || projects === undefined) {
    return undefined;
  }
  if (viewerId === undefined) return undefined;
  const ownIds = showAll
    ? undefined
    : new Set<string>(filterProjectsOwnedBy(projects.map((row) => row.project), viewerId ?? undefined)?.map((project) => project._id));
  const projectRows = projects.flatMap(({ project, status }): WorkRow[] => {
    if (ownIds !== undefined && !ownIds.has(project._id)) return [];
    if (isSomeoneElsesPersonal(project, viewerId ?? undefined)) return [];
    const repo = repos.find((app) => app._id === project.repoId);
    if (repo === undefined || !PROJECT_LIST_STAGES.includes(projectListStage(project, status))) return [];
    return [{ kind: "project", _id: project._id, project, status, repo }];
  });
  const sessionRows = repos.flatMap((repo): WorkRow[] => {
    const listed = sessionLists.get(repo._id) ?? [];
    const shown = showAll ? listed : (filterSessionsStartedBy(listed, viewerId ?? undefined) ?? []);
    return [...(todoLists.get(repo._id) ?? []), ...shown].map((session) => ({ kind: "session", _id: session._id, session, repo }));
  });
  return [...projectRows, ...sessionRows];
}
