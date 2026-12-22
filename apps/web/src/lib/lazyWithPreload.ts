import { lazy, type ComponentType } from "react";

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
