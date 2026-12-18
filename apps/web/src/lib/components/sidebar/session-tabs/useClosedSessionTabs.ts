import { useLocalStorage } from "usehooks-ts";

const CLOSED_SESSION_TABS_KEY = "eva:session-tabs:closed";

function parseClosedIds(value: string[]): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((id) => typeof id === "string");
}

export function useClosedSessionTabs() {
  const [closedIds, setClosedIds] = useLocalStorage<string[]>(
    CLOSED_SESSION_TABS_KEY,
    [],
  );
  const closed = parseClosedIds(closedIds);

  return {
    isClosed: (sessionId: string): boolean => closed.includes(sessionId),
    close: (sessionId: string) => {
      setClosedIds((prev) => {
        const ids = parseClosedIds(prev);
        return ids.includes(sessionId) ? ids : [...ids, sessionId];
      });
    },
    reopen: (sessionId: string) => {
      setClosedIds((prev) =>
        parseClosedIds(prev).filter((id) => id !== sessionId),
      );
    },
  };
}
