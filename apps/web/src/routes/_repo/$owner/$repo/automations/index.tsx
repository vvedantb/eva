import { createFileRoute, Navigate } from "@tanstack/react-router";

/** An app's old Hub address. */
export const Route = createFileRoute("/_repo/$owner/$repo/automations/")({
  component: AppHubRedirect,
});

function AppHubRedirect() {
  return <Navigate to="/automations" replace />;
}
