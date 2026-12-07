import { useSyncExternalStore } from "react";
import type { SessionListMode } from "@/lib/components/sidebar/_utils/sessionsSidebarSettings";

let mode: SessionListMode = "active";
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function setMode(next: SessionListMode) {
  mode = next;
  for (const listener of listeners) listener();
}

/**
 * The Sessions sidebar's Active / Archived mode, shared by the list and the
 * panel footer that holds the switch. Kept for the page's life, not saved.
 */
export function useSessionsListMode(): [
  SessionListMode,
  (mode: SessionListMode) => void,
] {
  return [useSyncExternalStore(subscribe, () => mode), setMode];
}
