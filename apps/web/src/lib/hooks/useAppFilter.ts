import { useQueryState } from "nuqs";
import { useLocalStorage } from "usehooks-ts";
import { appOverrideParser } from "@/lib/search-params";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";
import { ALL_APPS, resolveAppFilter } from "@eva/shared/appFilter";
import {
  APP_FILTER_STORAGE_KEY,
  savedAppFilterValue,
} from "@/lib/appFilterStorage";

/**
 * The app filter shared by every cross-app page (Projects, Stats, Today):
 * one saved choice, an app id or "all". A `?app=` link overrides it for that
 * visit; picking in the filter saves the choice and drops the override.
 */
export function useAppFilter(repos: RepoWithLogo[] | undefined) {
  const [saved, setSaved] = useLocalStorage(APP_FILTER_STORAGE_KEY, ALL_APPS);
  const [override, setOverride] = useQueryState("app", appOverrideParser);
  return {
    ...resolveAppFilter(repos, override ?? saved),
    setValue: (next: string) => {
      setSaved(next);
      void setOverride(null);
    },
  };
}

/**
 * The filter value a page will open with, read outside React (a route
 * prefetch): the `?app=` override, else the saved choice.
 */
export function initialAppFilterValue(searchStr: string): string {
  return new URLSearchParams(searchStr).get("app") || savedAppFilterValue();
}
