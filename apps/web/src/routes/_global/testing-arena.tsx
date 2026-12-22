import { createFileRoute } from "@tanstack/react-router";
import { RailSectionEmptyState } from "@/lib/components/sidebar/RailSectionEmptyState";

export const Route = createFileRoute("/_global/testing-arena")({
  staticData: { title: "Testing Arena" },
  component: TestingArenaGlobalPage,
});

function TestingArenaGlobalPage() {
  return <RailSectionEmptyState section="testing-arena" />;
}
