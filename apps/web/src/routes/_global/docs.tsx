import { createFileRoute } from "@tanstack/react-router";
import { CodebasePicker } from "@/lib/components/CodebasePicker";
import { repoHref } from "@/lib/utils/repoUrl";

export const Route = createFileRoute("/_global/docs")({
  staticData: { title: "Documents" },
  component: DocsGlobalPage,
});

function DocsGlobalPage() {
  return (
    <CodebasePicker
      hrefFor={(repo) =>
        `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/docs`
      }
    />
  );
}
