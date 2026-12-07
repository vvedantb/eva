import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  createFileRoute,
  Navigate,
  Outlet,
  useRouterState,
} from "@tanstack/react-router";
import {
  isSimpleViewHiddenGlobalSettingsPath,
} from "@/lib/hooks/simpleViewHidden";

export const Route = createFileRoute("/_global/settings")({
  component: GlobalSettingsLayout,
});

function GlobalSettingsLayout() {
  const simpleSandboxControls = useSimpleViewPart("sandboxControls");
  const pathname = useRouterState({ select: (s) => s.location.pathname });

  if (simpleSandboxControls && isSimpleViewHiddenGlobalSettingsPath(pathname)) {
    return <Navigate to="/settings/theme" replace />;
  }

  return <Outlet />;
}
