import {
  projectPullRequestLine,
  projectPullRequestTitle,
  type ProjectPullRequest,
} from "@eva/shared/projectView";
import { IconGitPullRequest } from "@tabler/icons-react";
import { ListRow } from "@vvedantb/ui";
import { prStateIconClass } from "@/lib/components/prStateIconClass";
import {
  FLAT_ROW_CLASS,
  FLAT_ROW_CONTENT_CLASS,
  ProjectFlatRowBody,
} from "./ProjectTaskRow";

/**
 * A Pull requests row: the PR icon in its state colour, the PR title, and
 * "#9003 · Open · via #904" (with the repo for a PR outside the project's
 * repo). A click opens the PR in a new tab.
 */
export function ProjectTaskPrRow({ pr }: { pr: ProjectPullRequest }) {
  const title = projectPullRequestTitle(pr);
  return (
    <ListRow
      link={<a href={pr.prUrl} target="_blank" rel="noreferrer" />}
      aria-label={`Open the PR ${title}`}
      className={FLAT_ROW_CLASS}
      contentClassName={FLAT_ROW_CONTENT_CLASS}
    >
      <ProjectFlatRowBody
        icon={
          <IconGitPullRequest
            size={14}
            className={prStateIconClass(pr.state)}
            aria-hidden
          />
        }
        title={title}
        line={projectPullRequestLine(pr)}
      />
    </ListRow>
  );
}
