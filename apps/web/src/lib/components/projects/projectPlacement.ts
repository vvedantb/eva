import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type Project = FunctionReturnType<typeof api.projects.list>[number];

export interface ProjectPlacement {
  hrefFor: (project: Project) => string;
  appFor?: (project: Project) => RepoWithLogo | undefined;
  scrollKey: string;
}
