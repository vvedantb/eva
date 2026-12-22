import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { createFileRoute, Navigate, Outlet } from "@tanstack/react-router";

export const Route = createFileRoute("/_repo/$owner/$repo/automations")({
  component: AutomationsLayout,
});

function AutomationsLayout() {
  const simpleNavigation = useSimpleViewPart("navigation");
  const { owner, repo } = Route.useParams();

  if (simpleNavigation) {
    return (
      <Navigate to="/$owner/$repo/projects" params={{ owner, repo }} replace />
    );
  }

  return <Outlet />;
}
