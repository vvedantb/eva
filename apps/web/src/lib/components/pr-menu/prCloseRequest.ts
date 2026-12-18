import { useSyncExternalStore } from "react";
import type { Id } from "@eva/backend";

export interface PrCloseTarget {
  repoId: Id<"githubRepos">;
  prNumber: number;
}

let current: PrCloseTarget | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

export function requestPrClose(target: PrCloseTarget | null): void {
  current = target;
  emit();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function usePrCloseRequest(): PrCloseTarget | null {
  return useSyncExternalStore(
    subscribe,
    () => current,
    () => null,
  );
}
