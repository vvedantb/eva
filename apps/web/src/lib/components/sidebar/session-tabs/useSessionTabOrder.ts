import { useLocalStorage } from "usehooks-ts";

const SESSION_TAB_ORDER_KEY = "eva:session-tabs:order";

function parseOrderByRepoId(
  value: Record<string, string[]>,
): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const [repoId, ids] of Object.entries(value)) {
    if (!Array.isArray(ids)) continue;
    out[repoId] = ids.filter((id) => typeof id === "string");
  }
  return out;
}

export function useSessionTabOrder() {
  const [orderByRepoId, setOrderByRepoId] = useLocalStorage<
    Record<string, string[]>
  >(SESSION_TAB_ORDER_KEY, {});
  const parsed = parseOrderByRepoId(orderByRepoId);

  return {
    orderFor: (repoId: string): readonly string[] => parsed[repoId] ?? [],
    setOrderFor: (repoId: string, ids: string[]) => {
      setOrderByRepoId((prev) => ({
        ...parseOrderByRepoId(prev),
        [repoId]: ids,
      }));
    },
  };
}
