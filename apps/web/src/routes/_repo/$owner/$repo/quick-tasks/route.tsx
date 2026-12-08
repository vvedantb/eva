import { createFileRoute } from "@tanstack/react-router";
import { QuickTasksClient } from "./QuickTasksClient";
import { prefetchQuickTasks } from "./_utils/prefetchQuickTasks";
import {
  parseCommentAnchorSearchField,
  parseDiffSearchFields,
} from "@/lib/search-params";

export const Route = createFileRoute("/_repo/$owner/$repo/quick-tasks")({
  staticData: { title: "Quick Tasks" },
  loader: ({ params }) => {
    void prefetchQuickTasks(params).catch(() => undefined);
  },
  component: QuickTasksClient,
  validateSearch: (search: Record<string, string>) => ({
    draft: typeof search.draft === "string" ? search.draft : undefined,
    ...parseDiffSearchFields(search),
    ...parseCommentAnchorSearchField(search),
  }),
});
