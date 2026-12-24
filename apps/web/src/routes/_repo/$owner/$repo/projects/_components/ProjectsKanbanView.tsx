import type { FunctionReturnType } from "convex/server";
import { useQuery } from "convex-helpers/react/cache/hooks";
import { api, type Id } from "@eva/backend";
import { firstNameByUserId, groupByReviewer, needsYouHint } from "@eva/shared";
import { m, AnimatePresence } from "motion/react";
import { Virtuoso } from "react-virtuoso";
import { firstPaintItemCount } from "@/lib/components/virtualFirstPaint";
import {
  KanbanColumn,
  KANBAN_COLUMN_WIDTH_CLASS,
} from "@/lib/components/kanban/KanbanColumn";
import type { ProjectStage } from "@eva/shared/projectStatus";
import type { ProjectListStatus } from "@eva/shared/projectView";
import {
  PROJECT_STAGES,
  projectListLeadingMark,
} from "@eva/shared/projectView";
import { projectStageConfig } from "@/lib/components/projects/ProjectPhaseBadge";
import { ProjectCard } from "@/lib/components/projects/ProjectCard";
import type { SelectionToggleOptions } from "@/lib/components/quick-tasks/selectionRange";
import { usePersistedScrollParent } from "@/lib/hooks/usePersistedScrollParent";
import { tokenTransition } from "@vvedantb/ui";
import type { ProjectPlacement } from "@/lib/components/projects/projectPlacement";
import { columnRows } from "@/lib/components/kanban/columnRows";
import { ReviewGroupHeader } from "@/lib/components/kanban/ReviewGroupHeader";
import { kanbanCardGlide } from "@/lib/components/kanban/kanbanCardGlide";

type Project = FunctionReturnType<typeof api.projects.list>[number];

interface ProjectsSelectionProps {
  isSelecting?: boolean;
  selectedIds?: Set<Id<"projects">>;
  onToggleSelect?: (
    id: Id<"projects">,
    options?: SelectionToggleOptions<Id<"projects">>,
  ) => void;
}

interface ProjectsKanbanViewProps extends ProjectsSelectionProps {
  projectsByPhase: Record<ProjectStage, Project[]>;
  visiblePhases: Set<ProjectStage>;
  statuses: ReadonlyMap<string, ProjectListStatus>;
  placement: ProjectPlacement;
  onArchive: (id: Id<"projects">, title: string) => void;
}

export function ProjectsKanbanView({
  projectsByPhase,
  visiblePhases,
  statuses,
  placement,
  onArchive,
  isSelecting,
  selectedIds,
  onToggleSelect,
}: ProjectsKanbanViewProps) {
  const viewerId = useQuery(api.auth.me, {});
  const users = useQuery(api.users.listAll);
  const names = new Map<string, string>(firstNameByUserId(users ?? []));
  const nameOf = (userId: string) => names.get(userId);

  return (
    <AnimatePresence initial={false}>
      {PROJECT_STAGES.flatMap((phase) =>
        visiblePhases.has(phase)
          ? [
              <m.div
                key={phase}
                layout
                className={`flex min-h-0 snap-center self-stretch ${KANBAN_COLUMN_WIDTH_CLASS}`}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 8 }}
                transition={tokenTransition.base}
              >
                <VirtualProjectColumn
                  phase={phase}
                  projects={projectsByPhase[phase]}
                  statuses={statuses}
                  viewerId={viewerId}
                  nameOf={nameOf}
                  placement={placement}
                  onArchive={onArchive}
                  isSelecting={isSelecting}
                  selectedIds={selectedIds}
                  onToggleSelect={onToggleSelect}
                />
              </m.div>,
            ]
          : [],
      )}
    </AnimatePresence>
  );
}

function VirtualProjectColumn({
  phase,
  projects,
  statuses,
  viewerId,
  nameOf,
  placement,
  onArchive,
  isSelecting = false,
  selectedIds,
  onToggleSelect,
}: ProjectsSelectionProps & {
  phase: ProjectStage;
  projects: Project[];
  statuses: ReadonlyMap<string, ProjectListStatus>;
  viewerId: string | undefined;
  nameOf: (userId: string) => string | undefined;
  placement: ProjectPlacement;
  onArchive: (id: Id<"projects">, title: string) => void;
}) {
  const { scrollParent, scrollRef } = usePersistedScrollParent(
    `${placement.scrollKey}/projects/kanban/${phase}`,
  );
  const groups =
    phase === "in_review"
      ? groupByReviewer(
          projects.map((project) => ({
            project,
            review: statuses.get(project._id)?.review,
          })),
          viewerId,
        ).map((group) => ({
          key: `waiting-on-${group.userId}`,
          items: group.rows.map((row) => row.project),
          header: (
            <ReviewGroupHeader
              group={group}
              viewerId={viewerId}
              nameOf={nameOf}
            />
          ),
        }))
      : undefined;
  const rows = columnRows(projects, groups);
  const columnIds = rows.flatMap((row) =>
    row.kind === "item" ? [row.item._id] : [],
  );

  return (
    <KanbanColumn
      id={phase}
      config={projectStageConfig[phase]}
      count={projects.length}
      droppable={false}
      emptyLabel="No projects"
      scrollRef={scrollRef}
    >
      {scrollParent && rows.length > 0 && (
        <Virtuoso
          customScrollParent={scrollParent}
          totalCount={rows.length}
          initialItemCount={firstPaintItemCount(rows.length)}
          computeItemKey={(index) => rows[index]?.key ?? index}
          overscan={200}
          itemContent={(index) => {
            const row = rows[index];
            if (row.kind === "header") return row.node;
            const project = row.item;
            const status = statuses.get(project._id);
            return (
              <m.div className="pb-1.5" {...kanbanCardGlide(project._id)}>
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
                  accentColor={projectStageConfig[phase].bar}
                  members={project.members}
                  projectLead={project.projectLead}
                  status={status}
                  sandboxStatus={project.sandboxStatus}
                  hasUnread={project.hasUnread}
                  isAwaitingAnswer={
                    projectListLeadingMark(project, status) ===
                    "awaiting_answer"
                  }
                  awaitingHint={needsYouHint(status?.review, viewerId, nameOf)}
                  archived={project.archivedAt !== undefined}
                  completed={project.completedAt !== undefined}
                  href={placement.hrefFor(project)}
                  app={placement.appFor?.(project)}
                  onArchive={() => onArchive(project._id, project.title)}
                  isSelecting={isSelecting}
                  isSelected={selectedIds?.has(project._id)}
                  onToggleSelect={(event) =>
                    onToggleSelect?.(project._id, {
                      range: event.shiftKey,
                      orderedIds: columnIds,
                    })
                  }
                />
              </m.div>
            );
          }}
        />
      )}
    </KanbanColumn>
  );
}
