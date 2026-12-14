import { createFileRoute } from "@tanstack/react-router";
import { RailSectionEmptyState } from "@/lib/components/sidebar/RailSectionEmptyState";

export const Route = createFileRoute("/_repo/$owner/$repo/testing-arena/")({
  staticData: { title: "Testing Arena" },
  component: TestingArenaPage,
});

function TestingArenaPage() {
  return <RailSectionEmptyState section="testing-arena" />;
}
