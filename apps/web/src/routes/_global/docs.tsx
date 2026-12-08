import { createFileRoute } from "@tanstack/react-router";
import { RailSectionEmptyState } from "@/lib/components/sidebar/RailSectionEmptyState";

export const Route = createFileRoute("/_global/docs")({
  staticData: { title: "Documents" },
  component: DocsGlobalPage,
});

function DocsGlobalPage() {
  return <RailSectionEmptyState section="docs" />;
}
