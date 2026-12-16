import {
  createFileRoute,
  Navigate,
  redirect,
  useParams,
  useRouterState,
} from "@tanstack/react-router";
import { z } from "zod";

import { useRepo } from "@/lib/contexts/RepoContext";
import { EntityNumIdGate } from "@/lib/components/EntityNumIdGate";
import {
  useAgentTaskByNumId,
  useProjectByNumId,
} from "@/lib/useResolveByNumId";
import { parseRouteNumId } from "@/lib/numId";
import { sandboxTabIdFromParam } from "@/lib/search-params";
import {
  isProjectSandboxTab,
  PROJECT_DEFAULT_SANDBOX_TAB,
  PROJECT_TASK_OPEN_TAB,
  projectTaskPanelFromSegment,
  type ProjectSandboxTab,
} from "@/lib/components/projects/projectSandboxTabs";
import type { ProjectView } from "@/lib/components/projects/useProjectTaskTabs";
import { ProjectDetailClient } from "../ProjectDetailClient";

const EVA_ROUTE_ID = "/_repo/$owner/$repo/projects/$numId/eva";
const EVA_REVIEW_ROUTE_ID = "/_repo/$owner/$repo/projects/$numId/eva/review";
const DETAILS_ROUTE_ID = "/_repo/$owner/$repo/projects/$numId/details";
const PREVIEW_ROUTE_ID = "/_repo/$owner/$repo/projects/$numId/preview";

const legacyTabsSearch = z.object({
  task: z.coerce.number().int().positive().optional(),
  tasks: z.union([z.number(), z.string()]).optional(),
});

/**
 * Project shell. Owns the whole detail page — header and body — so
 * switching Details/Eva/Preview, a coordinator rail tab, or a task tab swaps the
 * body only and leaves the header mounted. Every child route renders `null`;
 * they exist for their params and `beforeLoad` redirects. Eva is
 * `/projects/P/eva`, a task tab `/projects/P/T`; older `?task=T` and
 * `?tasks=` links redirect to those paths with no query.
 */
export const Route = createFileRoute("/_repo/$owner/$repo/projects/$numId")({
  staticData: { title: "Projects" },
  beforeLoad: ({ params, search, location }) => {
    const legacy = legacyTabsSearch.safeParse(search);
    if (!legacy.success) return;
    const { task, tasks } = legacy.data;
    if (task === undefined && tasks === undefined) return;
    const rest = { ...search, task: undefined, tasks: undefined };
    if (task !== undefined) {
      throw redirect({
        to: "/$owner/$repo/projects/$numId/$taskNumId",
        params: {
          owner: params.owner,
          repo: params.repo,
          numId: params.numId,
          taskNumId: String(task),
        },
        search: rest,
        replace: true,
      });
    }
    const query = new URLSearchParams(location.searchStr);
    query.delete("tasks");
    throw redirect({
      to: location.pathname,
      search: Object.fromEntries(query),
      replace: true,
    });
  },
  component: ProjectDetailShell,
});

function ProjectDetailShell() {
  const { numId } = Route.useParams();
  const { basePath, repoId } = useRepo();
  const params = useParams({ strict: false });
  const isEvaSurface = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === EVA_ROUTE_ID),
  });
  const isEvaReview = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === EVA_REVIEW_ROUTE_ID),
  });
  const isDetailsTab = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === DETAILS_ROUTE_ID),
  });
  const isPreviewTab = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === PREVIEW_ROUTE_ID),
  });

  const project = useProjectByNumId(numId, repoId);
  const taskNumId =
    typeof params.taskNumId === "string" ? params.taskNumId : undefined;
  const task = useAgentTaskByNumId(taskNumId, repoId);
  const sandboxTabParam =
    typeof params.sandboxTab === "string" ? params.sandboxTab : undefined;
  const taskPanelTabParam =
    typeof params.detailTab === "string" ? params.detailTab : undefined;

  const view: ProjectView = isDetailsTab
    ? "overview"
    : isPreviewTab
      ? "preview"
      : "coordinator";
  const selectedTaskNumId =
    taskNumId === undefined ? null : parseRouteNumId(taskNumId);

  if (task.redirectTo !== null) {
    return <Navigate to={task.redirectTo} search={true} replace />;
  }

  return (
    <EntityNumIdGate
      resolve={project}
      entityLabel="project"
      backTo={`${basePath}/projects`}
    >
      {(projectDoc) => (
        <ProjectDetailClient
          projectId={projectDoc._id}
          projectNumId={project.numId ?? undefined}
          view={view}
          selectedTaskNumId={selectedTaskNumId}
          sandboxTab={
            selectedTaskNumId !== null
              ? (projectTaskPanelFromSegment(taskPanelTabParam ?? "") ??
                PROJECT_TASK_OPEN_TAB)
              : isEvaSurface
                ? sandboxTabFrom(sandboxTabParam, isEvaReview)
                : PROJECT_DEFAULT_SANDBOX_TAB
          }
        />
      )}
    </EntityNumIdGate>
  );
}

function sandboxTabFrom(
  sandboxTabParam: string | undefined,
  isReview: boolean,
): ProjectSandboxTab {
  if (isReview) return "review";
  if (sandboxTabParam !== undefined) {
    const tabId = sandboxTabIdFromParam(sandboxTabParam);
    if (isProjectSandboxTab(tabId)) return tabId;
  }
  return PROJECT_DEFAULT_SANDBOX_TAB;
}
