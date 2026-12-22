import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  createFileRoute,
  Navigate,
  Outlet,
} from "@tanstack/react-router";

export const Route = createFileRoute("/_repo/$owner/$repo/settings")({
  component: SettingsLayout,
});

function SettingsLayout() {
  const simpleNavigation = useSimpleViewPart("navigation");
  const { owner, repo } = Route.useParams();

  if (simpleNavigation) {
    return <Navigate to="/$owner/$repo" params={{ owner, repo }} replace />;
  }

  return <Outlet />;
}
