import { createFileRoute, Navigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api } from "@eva/backend";
import { legacyTaskPageHref } from "@eva/shared/workRoute";
import { Spinner } from "@vvedantb/ui";
import { RedirectToCrossAppPage } from "@/lib/components/RedirectToCrossAppPage";
import { SESSIONS_BOARD_PATH } from "@/lib/components/sidebar/workViewPaths";
import { useRepo } from "@/lib/contexts/RepoContext";
import { parseRouteNumId } from "@/lib/numId";
import { sandboxTabIdFromParam } from "@/lib/search-params";
import { hrefToNavigateOptions } from "@/lib/utils/repoUrl";

export const Route = createFileRoute("/_repo/$owner/$repo/quick-tasks/$")({
  component: QuickTaskLinkRedirect,
});

function oldSandboxTab(rest: readonly string[]): string | undefined {
  if (rest[0] !== "sandbox" || rest[1] === undefined) return undefined;
  return sandboxTabIdFromParam(rest[1]);
}

function QuickTaskLinkRedirect() {
  const { _splat } = Route.useParams();
  const { repoId, basePath } = useRepo();
  const [numSegment = "", ...rest] = (_splat ?? "").split("/");
  const taskNumber = parseRouteNumId(numSegment);
  const page = useQuery(
    api.sessions.legacyTaskPage,
    taskNumber === null ? "skip" : { repoId, taskNumber },
  );
  if (taskNumber === null || page === null) {
    return <RedirectToCrossAppPage path={SESSIONS_BOARD_PATH} />;
  }
  if (page === undefined) {
    return (
      <div className="flex h-full items-center justify-center">
        <Spinner size="lg" />
      </div>
    );
  }
  const href = legacyTaskPageHref(basePath, page, oldSandboxTab(rest));
  return <Navigate {...hrefToNavigateOptions(href)} replace />;
}
