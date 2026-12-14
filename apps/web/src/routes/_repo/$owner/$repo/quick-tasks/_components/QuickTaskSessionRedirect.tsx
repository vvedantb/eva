import { CenteredSpinner } from "@vvedantb/ui";
import { Navigate } from "@tanstack/react-router";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import type { ReactNode } from "react";
import { useRepo } from "@/lib/contexts/RepoContext";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { TaskRouteSandboxTab } from "@/lib/search-params";
import { quickTaskSessionPaths } from "./QuickTaskTaskPageContent";

interface QuickTaskSessionRedirectProps {
  taskId: Id<"agentTasks"> | undefined;
  sandboxTab: TaskRouteSandboxTab | undefined;
  sessionRecordsOnly?: boolean;
  children: ReactNode;
}

/**
 * `/quick-tasks/N` opens the task at its session's address (`/sessions/M`). A
 * developer session's record opens the session page; a quick task opens its
 * Task surface, or the sandbox tab the old address named.
 */
export function QuickTaskSessionRedirect({
  taskId,
  sandboxTab,
  sessionRecordsOnly = false,
  children,
}: QuickTaskSessionRedirectProps) {
  const { basePath } = useRepo();
  const page = useQuery(
    api.agentTasks.sessionPage,
    taskId === undefined ? "skip" : { taskId },
  );
  if (taskId === undefined) return children;
  if (page === undefined) {
    return sessionRecordsOnly ? children : <CenteredSpinner label="Loading task" />;
  }
  if (page === null) return children;
  if (sessionRecordsOnly && !page.isSessionRecord) return children;
  const paths = quickTaskSessionPaths(basePath, page.numId);
  const href = page.isSessionRecord
    ? `${basePath}/sessions/${page.numId}`
    : sandboxTab === undefined
      ? paths.detail
      : paths.sandbox(sandboxTab);
  return <Navigate to={toInternalRepoHref(href)} search={true} replace />;
}
