import { createFileRoute, Navigate } from "@tanstack/react-router";
import { CodebasePicker } from "@/lib/components/CodebasePicker";
import { useSimpleView } from "@/lib/hooks/useSimpleView";
import {
  githubRepoPrimaryApp,
  groupByGithubRepo,
} from "@/lib/utils/repoGrouping";
import { repoHref } from "@/lib/utils/repoUrl";

export const Route = createFileRoute("/_global/reviews")({
  staticData: { title: "Reviews" },
  component: ReviewsGlobalPage,
});

function ReviewsGlobalPage() {
  const simpleView = useSimpleView();
  if (simpleView) return <Navigate to="/home" replace />;
  return (
    <CodebasePicker
      pick={(repos) => groupByGithubRepo(repos).map(githubRepoPrimaryApp)}
      hrefFor={(repo) =>
        `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/reviews`
      }
    />
  );
}
