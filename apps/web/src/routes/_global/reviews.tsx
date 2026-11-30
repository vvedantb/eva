import { createFileRoute, Navigate } from "@tanstack/react-router";
import { CodebasePicker } from "@/lib/components/CodebasePicker";
import { useSimpleView } from "@/lib/hooks/useSimpleView";
import {
  githubRepoLabel,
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
      cards={(repos) =>
        groupByGithubRepo(repos).map((apps) => ({
          repo: githubRepoPrimaryApp(apps),
          label: githubRepoLabel(apps),
        }))
      }
      hrefFor={(repo) =>
        `${repoHref(repo.owner, repo.name, repo.rootDirectory)}/reviews`
      }
    />
  );
}
