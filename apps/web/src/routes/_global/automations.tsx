import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { AutomationsHubClient } from "./automations/AutomationsHubClient";

export const Route = createFileRoute("/_global/automations")({
  staticData: { title: "Automations Hub" },
  component: AutomationsHubPage,
});

function AutomationsHubPage() {
  const simpleNavigation = useSimpleViewPart("navigation");
  if (simpleNavigation) {
    return <Navigate to="/home" replace />;
  }
  return <AutomationsHubClient />;
}
