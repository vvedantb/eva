import { parseAsString, useQueryStates } from "nuqs";
import type { Id } from "@eva/backend";
import {
  installDependenciesParser,
  linkedRepoIdsParser,
  repoGroupIdParser,
  stackBaseParser,
  stackOnPrParser,
} from "@/lib/search-params";

const newWorkParsers = {
  new: parseAsString,
  newRepo: parseAsString,
  stackOn: stackOnPrParser,
  stackBase: stackBaseParser,
};

/** Where a "+ New" opens: an app, a saved draft, or a pull request to stack on. */
export interface NewWorkTarget {
  repoId?: Id<"githubRepos">;
  draftId?: Id<"agentTasks">;
  stack?: { prNumber: number; headRef: string };
}

/**
 * The New dialog's open state, in the URL so any page or link opens it:
 * `new=1` is an empty form and `new=<draftId>` a saved draft; `newRepo` picks
 * the app; `stackOn` / `stackBase` stack the session on a pull request. The
 * linked codebases sit beside them (`useCodebasesSelection`).
 */
export function useNewWork() {
  const [params, setParams] = useQueryStates(newWorkParsers);
  const [, setCodebases] = useQueryStates({
    linked: linkedRepoIdsParser,
    group: repoGroupIdParser,
    deps: installDependenciesParser,
  });
  return {
    params,
    open: (target: NewWorkTarget = {}) => {
      void setParams({
        new: target.draftId ?? "1",
        newRepo: target.repoId ?? null,
        stackOn: target.stack?.prNumber ?? null,
        stackBase: target.stack?.headRef ?? null,
      });
    },
    switchRepo: (repoId: Id<"githubRepos">) => {
      void setParams({ newRepo: repoId, stackOn: null, stackBase: null });
      void setCodebases({ linked: null, group: null, deps: null });
    },
    close: () => {
      void setParams({ new: null, newRepo: null, stackOn: null, stackBase: null });
      void setCodebases({ linked: null, group: null, deps: null });
    },
  };
}
