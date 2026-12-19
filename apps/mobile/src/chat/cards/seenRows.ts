import { createContext, useContext, useSyncExternalStore } from "react";
import type { ListViewToken } from "react-native";

export type SeenRows = {
  onViewableItemsChanged: (info: { viewableItems: ListViewToken[] }) => void;
  subscribe: (listener: () => void) => () => void;
  has: (key: string) => boolean;
};

export function createSeenRows(): SeenRows {
  const seen = new Set<string>();
  const listeners = new Set<() => void>();
  return {
    onViewableItemsChanged: ({ viewableItems }) => {
      let added = false;
      for (const token of viewableItems) {
        if (token.key && !seen.has(token.key)) {
          seen.add(token.key);
          added = true;
        }
      }
      if (added) for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    has: (key) => seen.has(key),
  };
}

export const SeenRowsContext = createContext<SeenRows | null>(null);

export function useRowSeen(key: string): boolean {
  const rows = useContext(SeenRowsContext);
  return useSyncExternalStore(
    (listener) => rows?.subscribe(listener) ?? (() => {}),
    () => rows?.has(key) ?? true,
  );
}
