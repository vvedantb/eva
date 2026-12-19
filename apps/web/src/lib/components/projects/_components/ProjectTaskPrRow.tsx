import { prStateLabel } from "@eva/shared";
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
  ProjectInlineRowBody,
} from "./ProjectTaskRow";

export function ProjectTaskPrRow({ pr }: { pr: ProjectPullRequest }) {
  const title = projectPullRequestTitle(pr);
  return (
    <ListRow
      link={<a href={pr.prUrl} target="_blank" rel="noreferrer" />}
      aria-label={`Open the PR ${title}, ${prStateLabel(pr.state).toLowerCase()}`}
      className={FLAT_ROW_CLASS}
      contentClassName={FLAT_ROW_CONTENT_CLASS}
    >
      <ProjectInlineRowBody
        icon={
          <IconGitPullRequest
            size={14}
            className={prStateIconClass(pr.state)}
            aria-hidden
          />
        }
        title={title}
        meta={projectPullRequestLine(pr)}
      />
    </ListRow>
  );
}
