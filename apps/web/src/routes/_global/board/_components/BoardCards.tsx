import type { MouseEvent } from "react";
import { taskScheduledAt } from "@eva/backend";
import {
  boardColumn,
  needsYouHint,
  workCreatedAt,
  type BoardColumn,
} from "@eva/shared";
import type { QuickTaskPageRow } from "@eva/shared/quickTaskColumns";
import {
  projectListLeadingMark,
  projectPeopleIds,
} from "@eva/shared/projectView";
import type { AppProjectRow } from "@eva/shared/workRows";
import { ProjectCard } from "@/lib/components/projects/ProjectCard";
import { projectStageConfig } from "@/lib/components/projects/ProjectPhaseBadge";
import type { ProjectPlacement } from "@/lib/components/projects/projectPlacement";
import { QuickTaskCard } from "@/lib/components/quick-tasks/QuickTaskCard";
import type { TaskPlacement } from "@/lib/components/quick-tasks/taskPlacement";
import { useBoardPeople } from "./useBoardPeople";

/** How a card takes part in Select mode; undefined outside it. */
export interface CardSelection {
  isSelected: boolean;
  onToggle: (event: { shiftKey: boolean }) => void;
}

export function BoardSessionCard({
  session,
  placement,
  selection,
  onOpenMenu,
}: {
  session: QuickTaskPageRow;
  placement: TaskPlacement;
  selection?: CardSelection;
  onOpenMenu?: (button: HTMLElement) => void;
}) {
  const { users, viewerId, nameOf } = useBoardPeople();
  const card = (
    <QuickTaskCard
      app={placement.appFor?.(session)}
      id={session._id}
      title={session.title}
      description={session.descriptionPreview}
      status={boardColumn(session)}
      prState={session.prState}
      isAgentActive={session.isExecuting}
      hasUnread={session.hasUnread}
      isAwaitingAnswer={session.isAwaitingAnswer}
      awaitingHint={needsYouHint(session.review, viewerId, nameOf)}
      priority={session.priority}
      numId={session.numId}
      hasError={session.hasFailedRun}
      sandboxStatus={session.sandboxStatus}
      scheduledAt={taskScheduledAt(session)}
      tags={session.tags}
      createdByUser={users?.find((user) => user._id === session.createdBy)}
      createdAt={workCreatedAt(session)}
      href={placement.hrefFor(session)}
      onOpenMenu={onOpenMenu}
      onClick={
        selection
          ? (event: MouseEvent<HTMLElement>) => {
              event.preventDefault();
              selection.onToggle(event);
            }
          : undefined
      }
      isSelecting={selection !== undefined}
      isSelected={selection?.isSelected}
      onToggleSelect={selection?.onToggle}
    />
  );
  return placement.scopeCard ? placement.scopeCard(session, card) : card;
}

export function BoardProjectCard({
  row: { project, status },
  column,
  placement,
  selection,
  onArchive,
}: {
  row: AppProjectRow;
  column: BoardColumn;
  placement: ProjectPlacement;
  selection?: CardSelection;
  onArchive: () => void;
}) {
  const { viewerId, nameOf } = useBoardPeople();
  return (
    <ProjectCard
      projectId={project._id}
      repoId={project.repoId}
      userId={project.userId}
      title={project.title}
      description={project.description}
      rawInput={project.rawInput}
      branchName={project.branchName}
      numId={project.numId}
      createdAt={project._creationTime}
      accentColor={projectStageConfig[column].bar}
      members={project.members}
      projectLead={project.projectLead}
      personName={nameOf(projectPeopleIds(project)[0])}
      status={status}
      sandboxStatus={project.sandboxStatus}
      hasUnread={project.hasUnread}
      isAwaitingAnswer={
        projectListLeadingMark(project, status) === "awaiting_answer"
      }
      awaitingHint={needsYouHint(status?.review, viewerId, nameOf)}
      archived={project.archivedAt !== undefined}
      completed={project.completedAt !== undefined}
      href={placement.hrefFor(project)}
      app={placement.appFor?.(project)}
      onArchive={onArchive}
      isSelecting={selection !== undefined}
      isSelected={selection?.isSelected}
      onToggleSelect={selection?.onToggle}
    />
  );
}
