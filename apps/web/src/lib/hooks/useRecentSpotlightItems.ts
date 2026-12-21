import { useLocalStorage } from "usehooks-ts";

const SPOTLIGHT_RECENTS_KEY = "eva:spotlight:recents";

const MAX_RECENTS = 8;

export interface RecentSpotlightItem {
  type: string;
  title: string;
  subtitle: string;
  href: string;
  at: number;
}

function parseRecents(value: RecentSpotlightItem[]): RecentSpotlightItem[] {
  if (!Array.isArray(value)) return [];
  return value.filter(
    (item) =>
      item !== null &&
      typeof item === "object" &&
      typeof item.href === "string" &&
      typeof item.title === "string" &&
      typeof item.type === "string",
  );
}

export function useRecentSpotlightItems() {
  const [stored, setStored] = useLocalStorage<RecentSpotlightItem[]>(
    SPOTLIGHT_RECENTS_KEY,
    [],
  );

  return {
    recents: parseRecents(stored),
    record: (item: Omit<RecentSpotlightItem, "at">) => {
      setStored((prev) =>
        [
          { ...item, at: Date.now() },
          ...parseRecents(prev).filter((entry) => entry.href !== item.href),
        ].slice(0, MAX_RECENTS),
      );
    },
    forget: (href: string) => {
      setStored((prev) =>
        parseRecents(prev).filter((entry) => entry.href !== href),
      );
    },
  };
}
