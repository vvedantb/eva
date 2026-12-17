import { useRouterState } from "@tanstack/react-router";

/**
 * The pathname of the page on screen. `location` moves to the next address
 * as soon as a link is clicked, while the old page stays mounted until the
 * load commits. The router commits the new matches in the same batch that
 * clears `isLoading`, so from then on `location` is the page on screen.
 * `resolvedLocation` waits for the router's transition to settle, a commit or
 * more later, so layout keyed on it reshaped the new page after it painted.
 */
export function useRenderedPathname(): string {
  return useRouterState({
    select: (s) =>
      s.isLoading
        ? (s.resolvedLocation?.pathname ?? s.location.pathname)
        : s.location.pathname,
  });
}
