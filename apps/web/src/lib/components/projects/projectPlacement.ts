import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type Project = FunctionReturnType<typeof api.projects.list>[number];

/**
 * Where each project in a board, list or timeline links, and its app tag on
 * an "All apps" page. `scrollKey` scopes the saved scroll positions.
 */
export interface ProjectPlacement {
  hrefFor: (project: Project) => string;
  appFor?: (project: Project) => RepoWithLogo | undefined;
  scrollKey: string;
}
