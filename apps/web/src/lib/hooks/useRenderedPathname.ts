import { useRouterState } from "@tanstack/react-router";

export function useRenderedPathname(): string {
  return useRouterState({
    select: (s) =>
      s.isLoading
        ? (s.resolvedLocation?.pathname ?? s.location.pathname)
        : s.location.pathname,
  });
}
