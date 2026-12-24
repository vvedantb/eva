import { api } from "@eva/backend";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { usePerAppLists, usePerAppRows } from "./appFilter";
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

/**
 * Every open project and standalone session of `repos`, for the Work list:
 * only the viewer's own unless `showAll`. Done work is left out, and a
 * project's sessions are not listed. `undefined` until every app has loaded,
 * so rows do not jump between sections while the project statuses arrive.
 */
export function useWorkRows(repos: readonly WorkApp[] | undefined, showAll: boolean): WorkRow[] | undefined {
  const repoIds = repos?.map((repo) => repo._id);
  const sessionLists = usePerAppLists<WorkSession>(api.sessions.list, "sessions", repoIds);
  const projects = usePerAppRows<WorkProject>(api.projects.list, "projects", repoIds);
  const statuses = usePerAppRows<WorkProjectStatus>(api.projects.listStatusesForRepo, "project-statuses", repoIds);
  const viewerId = useQuery(api.auth.me, showAll ? "skip" : {});
  if (repos === undefined || sessionLists === undefined || projects === undefined || statuses === undefined) {
    return undefined;
  }
  if (!showAll && viewerId === undefined) return undefined;
  const shownProjects = showAll ? projects : (filterProjectsOwnedBy(projects, viewerId ?? undefined) ?? []);
  const statusById = new Map<string, WorkProjectStatus>(statuses.map((status) => [status.projectId, status]));
  const projectRows = shownProjects.flatMap((project): WorkRow[] => {
    const repo = repos.find((app) => app._id === project.repoId);
    const status = statusById.get(project._id);
    if (repo === undefined || !PROJECT_LIST_STAGES.includes(projectListStage(project, status))) return [];
    return [{ kind: "project", _id: project._id, project, status, repo }];
  });
  const sessionRows = repos.flatMap((repo): WorkRow[] => {
    const listed = sessionLists.get(repo._id) ?? [];
    const shown = showAll ? listed : (filterSessionsStartedBy(listed, viewerId ?? undefined) ?? []);
    return shown.map((session) => ({ kind: "session", _id: session._id, session, repo }));
  });
  return [...projectRows, ...sessionRows];
}
