import { createFileRoute } from "@tanstack/react-router";
import { RailSectionEmptyState } from "@/lib/components/sidebar/RailSectionEmptyState";

export const Route = createFileRoute("/_repo/$owner/$repo/documents/")({
  staticData: { title: "Documents" },
  component: DocsIndexPage,
});

function DocsIndexPage() {
  return <RailSectionEmptyState section="documents" />;
}
