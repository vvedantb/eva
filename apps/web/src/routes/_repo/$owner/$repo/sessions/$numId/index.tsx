import { createFileRoute } from "@tanstack/react-router";

/**
 * `/sessions/N` names no surface: the session shell (`SessionTaskPage`)
 * opens Task or Sandbox once it reads the session's task status.
 */
export const Route = createFileRoute("/_repo/$owner/$repo/sessions/$numId/")({
  component: () => null,
});
