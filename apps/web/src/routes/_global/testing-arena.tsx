import { createFileRoute } from "@tanstack/react-router";
import { CodebasePicker } from "@/lib/components/CodebasePicker";
import { repoHref } from "@/lib/utils/repoUrl";

export const Route = createFileRoute("/_global/testing-arena")({
  staticData: { title: "Testing Arena" },
  component: TestingArenaGlobalPage,
});

function TestingArenaGlobalPage() {
  return (
    <CodebasePicker
      hrefFor={(repo) =>
        `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/testing-arena`
      }
    />
  );
}
