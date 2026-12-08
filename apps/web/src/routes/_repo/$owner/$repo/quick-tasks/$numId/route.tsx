import { createFileRoute } from "@tanstack/react-router";
import { prefetchQuickTask } from "../_utils/prefetchQuickTasks";

export const Route = createFileRoute("/_repo/$owner/$repo/quick-tasks/$numId")({
  loader: ({ params }) => {
    void prefetchQuickTask(params).catch(() => undefined);
  },
  component: () => null,
});
