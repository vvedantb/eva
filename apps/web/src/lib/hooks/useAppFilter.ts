import { useQueryState } from "nuqs";
import { useLocalStorage } from "usehooks-ts";
import { z } from "zod";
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
  const { selected, apps } = appFilterApps(repos, override ?? saved);
  return {
    value: selected ? selected._id : ALL_APPS,
    selected,
    apps,
    setValue: (next: string) => {
      setSaved(next);
      void setOverride(null);
    },
  };
}

/** The apps a filter value shows: the picked app, or every app for "all" or an unknown id. */
export function appFilterApps<Repo extends { _id: string }>(
  repos: Repo[] | undefined,
  value: string,
) {
  const selected = repos?.find((repo) => repo._id === value);
  return {
    selected,
    apps: repos === undefined ? undefined : selected ? [selected] : repos,
  };
}

const savedValue = z.string().catch(ALL_APPS);

/**
 * The filter value a page will open with, read outside React (a route
 * prefetch): the `?app=` override, else the saved choice.
 */
export function initialAppFilterValue(searchStr: string): string {
  const override = new URLSearchParams(searchStr).get("app");
  if (override) return override;
  const raw = localStorage.getItem(APP_FILTER_STORAGE_KEY);
  if (raw === null) return ALL_APPS;
  try {
    return savedValue.parse(JSON.parse(raw));
  } catch {
    return ALL_APPS;
  }
}
