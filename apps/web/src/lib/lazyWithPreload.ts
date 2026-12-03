import { lazy, type ComponentType } from "react";

/**
 * `React.lazy` plus a `preload()` to call on hover or focus, so the chunk is
 * usually loaded before the click. A failed load is forgotten, so the next
 * call retries (a stale deploy's chunk 404 is then handled by the reload).
 */
export function lazyWithPreload<P extends object>(
  load: () => Promise<ComponentType<P>>,
) {
  let pending: Promise<ComponentType<P>> | undefined;
  const preload = () => {
    pending ??= load().catch((error: Error) => {
      pending = undefined;
      throw error;
    });
    return pending;
  };
  const Component = lazy(() =>
    preload().then((component) => ({ default: component })),
  );
  return Object.assign(Component, { preload });
}
