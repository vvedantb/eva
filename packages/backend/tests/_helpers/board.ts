import type { TestConvexForDataModel } from "convex-test";
import { api } from "../../convex/_generated/api";
import type { DataModel, Id } from "../../convex/_generated/dataModel";
import { NON_DRAFT_TASK_STATUSES } from "../../convex/validators";

/** Every quick task the Board shows for a repo, read column by column as the apps do. */
export async function readBoard(
  asUser: Pick<TestConvexForDataModel<DataModel>, "query">,
  repoId: Id<"githubRepos">,
) {
  const columns = await Promise.all(
    NON_DRAFT_TASK_STATUSES.map((status) =>
      asUser.query(api.sessions.listBoardPage, {
        repoIds: [repoId],
        status,
        q: "",
        user: "all",
        tags: [],
        timeRange: "all",
        sortField: "created",
        sortDir: "asc",
        now: Date.now(),
        paginationOpts: { numItems: 100, cursor: null },
      }),
    ),
  );
  return columns.flatMap((column) => column.page);
}
