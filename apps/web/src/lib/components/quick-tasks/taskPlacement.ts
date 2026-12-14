import type { ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api, Id } from "@eva/backend";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type Task = FunctionReturnType<typeof api.agentTasks.getAllTasks>[number];

/**
 * Which apps a quick-task board or list shows, where each card links, and
 * (on "All apps") its app tag and the app context its menus need.
 * `oneAppActions: false` hides actions that act on a whole app (Run All).
 */
export interface TaskPlacement {
  repoIds: readonly Id<"githubRepos">[];
  hrefFor: (task: Task) => string;
  appFor?: (task: Task) => RepoWithLogo | undefined;
  scopeCard?: (task: Task, card: ReactNode) => ReactNode;
  scrollKey: string;
  oneAppActions?: boolean;
}
