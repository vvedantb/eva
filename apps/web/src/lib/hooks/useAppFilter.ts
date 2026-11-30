import { useQueryState } from "nuqs";
import { useLocalStorage } from "usehooks-ts";
import { appOverrideParser } from "@/lib/search-params";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

export const ALL_APPS = "all";

const APP_FILTER_STORAGE_KEY = "eva:app-filter:v1";

/**
 * The app filter shared by every cross-app page (Projects, Stats, Today):
 * one saved choice, an app id or "all". A `?app=` link overrides it for that
 * visit; picking in the filter saves the choice and drops the override.
 */
export function useAppFilter(repos: RepoWithLogo[] | undefined) {
  const [saved, setSaved] = useLocalStorage(APP_FILTER_STORAGE_KEY, ALL_APPS);
  const [override, setOverride] = useQueryState("app", appOverrideParser);
  const value = override ?? saved;
  const selected = repos?.find((repo) => repo._id === value);
  return {
    value: selected ? selected._id : ALL_APPS,
    selected,
    apps: repos === undefined ? undefined : selected ? [selected] : repos,
    setValue: (next: string) => {
      setSaved(next);
      void setOverride(null);
    },
  };
}
