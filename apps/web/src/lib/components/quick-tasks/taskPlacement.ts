import type { ReactNode } from "react";
import type { FunctionReturnType } from "convex/server";
import type { api, Id } from "@eva/backend";
import type { RepoWithLogo } from "@/lib/utils/repoGrouping";

type Task = FunctionReturnType<typeof api.sessions.listBoardPage>["page"][number];

export interface TaskPlacement {
  repoIds: readonly Id<"githubRepos">[];
  hrefFor: (task: Task) => string;
  appFor?: (task: Task) => RepoWithLogo | undefined;
  scopeCard?: (task: Task, card: ReactNode) => ReactNode;
  scrollKey: string;
  oneAppActions?: boolean;
}
