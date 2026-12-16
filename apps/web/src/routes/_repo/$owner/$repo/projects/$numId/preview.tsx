import { createFileRoute } from "@tanstack/react-router";

/** The project Preview tab (`/projects/P/preview`); the `$numId` layout renders it. */
export const Route = createFileRoute(
  "/_repo/$owner/$repo/projects/$numId/preview",
)({
  component: () => null,
});
