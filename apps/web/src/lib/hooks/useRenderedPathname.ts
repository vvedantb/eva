import { useRouterState } from "@tanstack/react-router";

/**
 * The pathname of the page on screen. `useLocation` moves to the next address
 * as soon as a link is clicked, while the old page stays mounted until the new
 * one is ready; layout chosen from that address reshapes the outgoing page.
 */
export function useRenderedPathname(): string {
  return useRouterState({
    select: (s) => s.resolvedLocation?.pathname ?? s.location.pathname,
  });
}
