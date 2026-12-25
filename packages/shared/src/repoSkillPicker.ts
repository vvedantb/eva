import { api } from "@eva/backend";
import type { Id } from "@eva/backend";
import { type ConvexReactClient, useConvex } from "convex/react";
import { useSyncExternalStore } from "react";

const heldRepos = new WeakMap<ConvexReactClient, Set<Id<"githubRepos">>>();

/** The repo's skills for the "/" menu. The first use keeps them live until the page closes, so later chats do not load them again. */
export function useRepoSkillPicker(repoId: Id<"githubRepos"> | undefined) {
  const client = useConvex();
  const watch = repoId && client.watchQuery(api.repoSkills.listForPicker, { repoId });
  const subscribe = (listener: () => void) => {
    if (!watch) return () => {};
    const held = heldRepos.get(client) ?? new Set();
    if (!held.has(repoId)) {
      heldRepos.set(client, held.add(repoId));
      watch.onUpdate(() => {});
    }
    return watch.onUpdate(listener);
  };
  const snapshot = () => watch?.localQueryResult();
  return useSyncExternalStore(subscribe, snapshot, snapshot);
}
