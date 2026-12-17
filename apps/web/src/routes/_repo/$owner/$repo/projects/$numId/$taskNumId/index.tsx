import { createFileRoute } from "@tanstack/react-router";

/**
 * A project task tab (`/projects/P/T`): the `$numId` layout renders the
 * project page with that task's chat tab selected.
 */
export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/$taskNumId/",
)({
  component: () => null,
});
