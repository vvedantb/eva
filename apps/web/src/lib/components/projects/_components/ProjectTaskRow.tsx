import type { Id } from "@eva/backend";
import { projectTaskPath, workUpdatedAt } from "@eva/shared";
import { compactRelativeTime } from "@eva/shared/dates";
import type {
  ProjectTaskRowLine,
  ProjectTaskView,
} from "@eva/shared/projectView";
import { IconLock } from "@tabler/icons-react";
import {
  cn,
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  ListRow,
} from "@vvedantb/ui";
import type { ReactNode } from "react";
import { DynamicLink } from "@/lib/components/DynamicLink";
import { TaskCardMenuItems } from "@/lib/components/quick-tasks/_components/TaskCardMenuItems";
import { useTaskMenu } from "@/lib/components/quick-tasks/_components/useTaskMenu";
import { toInternalRepoHref } from "@/lib/utils/repoUrl";
import type { ProjectTaskListRow } from "../useProjectStatus";
import { projectTaskDisplayStatusConfig } from "../ProjectPhaseBadge";

export const FLAT_ROW_CLASS = "bg-transparent";
export const FLAT_ROW_CONTENT_CLASS = "px-2 py-1.5";

export function ProjectInlineRowBody({
  icon,
  title,
  meta,
  detail,
  trailing,
}: {
  icon: ReactNode;
  title: string;
  meta?: string;
  detail?: string;
  trailing?: ReactNode;
}) {
  return (
    <div className="flex items-start gap-2.5">
      <span className="flex h-5 shrink-0 items-center">{icon}</span>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2.5">
          <span className="min-w-0 truncate text-2sm font-medium leading-5 text-foreground">
            {title}
          </span>
          {meta ? (
            <span className="shrink-0 whitespace-nowrap text-xs leading-5 text-muted-foreground">
              {meta}
            </span>
          ) : null}
        </div>
        {detail ? (
          <p className="truncate text-xs leading-4 text-muted-foreground">
            {detail}
          </p>
        ) : null}
      </div>
      {trailing}
    </div>
  );
}

export function RowAge({
  at,
  className,
}: {
  at: number;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "flex h-5 shrink-0 items-center text-2xs tabular-nums text-muted-foreground/70",
        className,
      )}
    >
      {compactRelativeTime(at)}
    </span>
  );
}

export function ProjectTaskRow({
  task,
  view,
  open = false,
  line,
  onSelectTask,
  basePath,
  projectNumId,
  readOnly,
}: {
  task: ProjectTaskListRow;
  view: ProjectTaskView;
  open?: boolean;
  line: ProjectTaskRowLine;
  onSelectTask: (id: Id<"sessions">) => void;
  basePath: string;
  projectNumId: number | undefined;
  readOnly: boolean;
}) {
  const config = projectTaskDisplayStatusConfig[view.displayStatus];
  const StatusIcon = config.icon;
  const icon = <StatusIcon size={14} className={config.text} aria-hidden />;
  const href =
    projectNumId !== undefined && task.numId !== undefined
      ? projectTaskPath(basePath, projectNumId, task.numId)
      : `${basePath}/projects`;
  const { menuProps, dialogs, hasDialogOpen } = useTaskMenu({
    id: task._id,
    title: task.title,
    status: task.workStatus,
    href,
    showOpenInNewTab: true,
    projectId: task.projectId,
    repoId: task.repoId,
    archived: task.deletedAt !== undefined,
  });
  if (task.locked === true) {
    return (
      <ListRow
        title="You do not have access to this repo"
        className={FLAT_ROW_CLASS}
        contentClassName={FLAT_ROW_CONTENT_CLASS}
      >
        <ProjectInlineRowBody
          icon={icon}
          title="Locked task"
          meta={line.number}
          detail={line.actionReason}
          trailing={
            <IconLock
              size={14}
              className="mt-0.5 shrink-0 text-muted-foreground"
              aria-hidden
            />
          }
        />
      </ListRow>
    );
  }
  const row = (
    <ListRow
      link={<DynamicLink to={toInternalRepoHref(href)} search={true} />}
      onClick={(event) => {
        event.preventDefault();
        if (!hasDialogOpen) onSelectTask(task._id);
      }}
      aria-label={`${task.title}, ${line.full}`}
      aria-current={open ? "true" : undefined}
      className={open ? "bg-surface-secondary hover:bg-surface-secondary" : FLAT_ROW_CLASS}
      contentClassName={FLAT_ROW_CONTENT_CLASS}
    >
      <ProjectInlineRowBody
        icon={icon}
        title={task.title}
        meta={line.number}
        detail={line.actionReason}
        trailing={<RowAge at={workUpdatedAt(task)} />}
      />
    </ListRow>
  );
  if (readOnly) return row;
  return (
    <>
      <ContextMenu>
        <ContextMenuTrigger asChild>{row}</ContextMenuTrigger>
        <ContextMenuContent onClick={(event) => event.stopPropagation()}>
          <TaskCardMenuItems variant="context" {...menuProps} />
        </ContextMenuContent>
      </ContextMenu>
      {dialogs}
    </>
  );
}
