import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import {
  quickTaskLinkHref,
  quickTaskSessionPageArgs,
} from "@eva/shared/quickTaskSessionPage";
import { Spinner } from "@vvedantb/ui";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";
import { SESSIONS_BOARD_PATH } from "@/lib/components/sidebar/railViewPaths";
import { ProjectTaskPageRedirect } from "@/lib/components/tasks/ProjectTaskPageRedirect";
import { useRepo } from "@/lib/contexts/RepoContext";
import { parseRouteNumId } from "@/lib/numId";
import { sandboxTabIdFromParam } from "@/lib/search-params";
import { hrefToNavigateOptions, toInternalRepoHref } from "@/lib/utils/repoUrl";

/**
 * An old quick task address (`/quick-tasks/N`, `/quick-tasks/N/sandbox/<tab>`
 * or `/quick-tasks/N/sandbox/review/…`). Quick task N is the task's number,
 * not its session's, so it resolves through `sessionPageByNumId`; a project
 * task's goes to its project, and anything else to the Sessions Board.
 */
export const Route = createFileRoute("/_repo/$owner/$repo/quick-tasks/$")({
  component: QuickTaskLinkRedirect,
});

function oldSandboxTab(rest: readonly string[]): string | undefined {
  if (rest[0] !== "sandbox" || rest[1] === undefined) return undefined;
  return sandboxTabIdFromParam(rest[1]);
}

function QuickTaskLinkRedirect() {
  const { _splat } = Route.useParams();
  const { repo, basePath } = useRepo();
  const [numSegment = "", ...rest] = (_splat ?? "").split("/");
  const numId = parseRouteNumId(numSegment);
  const page = useQuery(
    api.agentTasks.sessionPageByNumId,
    numId === null ? "skip" : quickTaskSessionPageArgs(repo, numId),
  );
  if (numId === null) return <RedirectToCrossAppPage path={SESSIONS_BOARD_PATH} />;
  if (page === undefined) return <CenteredLoading />;
  if (page === null) return <ProjectTaskLinkRedirect numId={numId} />;
  const href = quickTaskLinkHref(basePath, page, oldSandboxTab(rest));
  return (
    <Navigate {...hrefToNavigateOptions(toInternalRepoHref(href))} replace />
  );
}

function ProjectTaskLinkRedirect({ numId }: { numId: number }) {
  const { repoId } = useRepo();
  const task = useQuery(api.agentTasks.getByNumId, { repoId, numId });
  if (task === undefined) return <CenteredLoading />;
  if (task === null || task.projectId === undefined) {
    return <RedirectToCrossAppPage path={SESSIONS_BOARD_PATH} />;
  }
  return <ProjectTaskPageRedirect task={task} />;
}

function CenteredLoading() {
  return (
    <div className="flex h-full items-center justify-center">
      <Spinner size="lg" />
    </div>
  );
}
