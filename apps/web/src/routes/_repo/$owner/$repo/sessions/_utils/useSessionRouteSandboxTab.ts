import { useRouterState } from "@tanstack/react-router";
import { sandboxTabIdFromParam } from "@/lib/search-params";

const SESSION_REVIEW_PATH = /\/sessions\/[^/]+\/review(?:\/|$)/;

/**
 * The `$sandboxTab` segment of the current session URL: a sandbox tab, a
 * custom-tab name slug or the Task surface (`SESSION_TASK_SEGMENT`). Review
 * lives under nested `/review/…` routes. Undefined at `/sessions/N`, which
 * names neither.
 */
export function useSessionRouteSandboxTab(): string | undefined {
  return useRouterState({
    select: (s) => {
      if (SESSION_REVIEW_PATH.test(s.location.pathname)) return "review";
      for (const match of s.matches) {
        const sandboxTab =
          "sandboxTab" in match.params ? match.params.sandboxTab : undefined;
        if (typeof sandboxTab === "string" && sandboxTab.length > 0) {
          return sandboxTabIdFromParam(sandboxTab);
        }
      }
      return undefined;
    },
  });
}
