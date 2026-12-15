import { useParams, useRouterState } from "@tanstack/react-router";
import type { TaskDetailTab } from "@/lib/components/tasks/_components/task-detail-constants";
import {
  isTaskRouteSandboxTab,
  sandboxTabIdFromParam,
  type TaskRouteSandboxTab,
} from "@/lib/search-params";

export type QuickTaskRouteState =
  | { surface: "detail"; detailTab: TaskDetailTab; sandboxTab?: undefined }
  | {
      surface: "sandbox";
      sandboxTab: TaskRouteSandboxTab;
      detailTab: TaskDetailTab;
    };

const SANDBOX_REVIEW_PATH = /\/sandbox\/review(?:\/|$)/;
const SANDBOX_TAB_PATH = /\/sandbox\/([^/]+)/;

/**
 * The sandbox tab a quick-task address names, or undefined for its detail.
 * Sandbox stays at `/quick-tasks/$numId/sandbox/$sandboxTab`, with Review at
 * `/sandbox/review/summary`, `/sandbox/review/timeline`, or
 * `/sandbox/review/diffs/…`. Pure, so the route loader reads it too.
 */
export function quickTaskSandboxTab(
  pathname: string,
): TaskRouteSandboxTab | undefined {
  if (SANDBOX_REVIEW_PATH.test(pathname)) return "review";
  const segment = SANDBOX_TAB_PATH.exec(pathname)?.[1];
  if (segment === undefined) return undefined;
  const sandboxTab = sandboxTabIdFromParam(segment);
  return isTaskRouteSandboxTab(sandboxTab) ? sandboxTab : undefined;
}

/**
 * Reads the active quick-task child segment (detail or sandbox) from the
 * matched route without remounting the parent layout. Detail lives at
 * `/quick-tasks/$numId` (no tab segment); sandbox tabs at
 * `quickTaskSandboxTab`.
 */
export function useQuickTaskRouteState(): QuickTaskRouteState | null {
  const params = useParams({ strict: false });
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  const sandboxTab = quickTaskSandboxTab(pathname);
  if (sandboxTab !== undefined) {
    return { surface: "sandbox", sandboxTab, detailTab: "activity" };
  }

  if (typeof params.numId === "string") {
    return { surface: "detail", detailTab: "activity" };
  }

  return null;
}
