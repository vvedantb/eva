import { createFileRoute } from "@tanstack/react-router";
import { CodebasePicker } from "@/lib/components/CodebasePicker";
import { repoSessionsIndexPath } from "@/lib/components/sidebar/_utils/repoSessionPaths";

export const Route = createFileRoute("/_global/sessions")({
  staticData: { title: "Sessions" },
  component: SessionsCodebasePicker,
});

function SessionsCodebasePicker() {
  return <CodebasePicker hrefFor={repoSessionsIndexPath} />;
}
