import { createFileRoute } from "@tanstack/react-router";
import { QuickTasksClient } from "./QuickTasksClient";
import { prefetchQuickTasks } from "./_utils/prefetchQuickTasks";
import { redirectToQuickTaskSession } from "./_utils/redirectToQuickTaskSession";
import {
  parseCommentAnchorSearchField,
  parseDiffSearchFields,
} from "@/lib/search-params";

export const Route = createFileRoute("/_repo/$owner/$repo/quick-tasks")({
  staticData: { title: "Quick Tasks" },
  loader: async ({ params, location, context }) => {
    void prefetchQuickTasks(params).catch(() => undefined);
    await redirectToQuickTaskSession(
      params,
      location,
      context.getConvexToken,
    );
  },
  component: QuickTasksClient,
  validateSearch: (search: Record<string, string>) => ({
    draft: typeof search.draft === "string" ? search.draft : undefined,
    ...parseDiffSearchFields(search),
    ...parseCommentAnchorSearchField(search),
  }),
});
