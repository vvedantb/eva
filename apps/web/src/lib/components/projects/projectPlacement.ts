import type { WorkProject } from "@eva/shared/workRows";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

export interface ProjectPlacement {
  hrefFor: (project: WorkProject) => string;
  appFor?: (project: WorkProject) => RepoWithLogo | undefined;
}
