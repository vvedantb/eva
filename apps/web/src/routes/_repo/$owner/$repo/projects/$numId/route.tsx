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
  projectTaskPanelPathTab,
  projectTaskTabList,
  projectTaskTabsSearchValue,
  type ProjectSandboxTab,
} from "@/lib/components/projects/projectSandboxTabs";
import type { ProjectView } from "@/lib/components/projects/useProjectTaskTabs";
import { ProjectDetailClient } from "../ProjectDetailClient";

const SANDBOX_ROUTE_ID = "/_repo/$owner/$repo/projects/$numId/sandbox";
const SANDBOX_REVIEW_ROUTE_ID =
  "/_repo/$owner/$repo/projects/$numId/sandbox/review";
const OVERVIEW_ROUTE_ID = "/_repo/$owner/$repo/projects/$numId/overview";

const legacyTaskSearch = z.object({
  task: z.coerce.number().int().positive(),
  tasks: z.union([z.number(), z.string()]).optional(),
});

/**
 * Project shell. Owns the whole detail page — header and body — so
 * switching Project/Eva, a coordinator rail tab, or a task tab swaps the
 * body only and leaves the header mounted. Every child route renders `null`;
 * they exist for their params and `beforeLoad` redirects. A task tab is
 * `/projects/P/T`; an older `?task=T` link redirects there.
 */
export const Route = createFileRoute("/_repo/$owner/$repo/projects/$numId")({
  staticData: { title: "Projects" },
  beforeLoad: ({ params, search }) => {
    const legacy = legacyTaskSearch.safeParse(search);
    if (!legacy.success) return;
    const { task, tasks } = legacy.data;
    const list = projectTaskTabList(
      String(tasks ?? "")
        .split(",")
        .flatMap((text) => parseRouteNumId(text) ?? []),
      task,
    );
    throw redirect({
      to: "/$owner/$repo/projects/$numId/$taskNumId",
      params: {
        owner: params.owner,
        repo: params.repo,
        numId: params.numId,
        taskNumId: String(task),
      },
      search: {
        ...search,
        task: undefined,
        tasks: projectTaskTabsSearchValue(list, task),
      },
      replace: true,
    });
  },
  component: ProjectDetailShell,
});

function ProjectDetailShell() {
  const { numId } = Route.useParams();
  const { basePath, repoId } = useRepo();
  const params = useParams({ strict: false });
  const isSandboxSurface = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === SANDBOX_ROUTE_ID),
  });
  const isSandboxReview = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === SANDBOX_REVIEW_ROUTE_ID),
  });
  const isOverviewTab = useRouterState({
    select: (s) => s.matches.some((m) => m.routeId === OVERVIEW_ROUTE_ID),
  });

  const project = useProjectByNumId(numId, repoId);
  const taskNumId =
    typeof params.taskNumId === "string" ? params.taskNumId : undefined;
  const task = useAgentTaskByNumId(taskNumId, repoId);
  const sandboxTabParam =
    typeof params.sandboxTab === "string" ? params.sandboxTab : undefined;
  const taskPanelTabParam =
    typeof params.detailTab === "string" ? params.detailTab : undefined;

  const view: ProjectView = isOverviewTab ? "overview" : "coordinator";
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
              ? (projectTaskPanelPathTab(taskPanelTabParam ?? "") ??
                PROJECT_TASK_OPEN_TAB)
              : isSandboxSurface
                ? sandboxTabFrom(sandboxTabParam, isSandboxReview)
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
