import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { IconGitPullRequest } from "@tabler/icons-react";
import { api } from "@eva/backend";
import { projectTaskFacts } from "@eva/shared/projectView";
import { prStateIconClass } from "@/lib/components/prStateIconClass";
import type { ProjectTaskListRow } from "./useProjectStatus";

export function ProjectTaskFacts({ task }: { task: ProjectTaskListRow }) {
  const hideGitDetails = useSimpleViewPart("gitDetails");
  const repos = useQuery(api.githubRepos.list, {});
  const prs = useQuery(
    api.pullRequests.listForOwner,
    hideGitDetails ? "skip" : { owner: { kind: "session", sessionId: task._id } },
  );
  const sessionRepos = useQuery(api.sessions.listRepos, { sessionId: task._id });
  const linkedRepoIds = (sessionRepos ?? [])
    .filter((repo) => repo.kind !== "primary")
    .map((repo) => repo.repoId);
  const facts = projectTaskFacts({ ...task, linkedRepoIds }, repos ?? [], prs ?? []);
  return (
    <p className="flex min-w-0 items-center gap-1.5 overflow-hidden whitespace-nowrap text-xs text-muted-foreground">
      <span className="truncate">{facts.text}</span>
      {facts.prs.map((pr) => (
        <span key={pr.prUrl} className="inline-flex shrink-0 items-center gap-1.5">
          <span aria-hidden>·</span>
          <a
            href={pr.prUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 hover:text-foreground hover:underline"
          >
            <IconGitPullRequest
              size={12}
              className={prStateIconClass(pr.state)}
              aria-hidden
            />
            {pr.label}
          </a>
        </span>
      ))}
    </p>
  );
}
