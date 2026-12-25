import { prShortLabel } from "@eva/shared/projectView";
import { IconGitPullRequest, IconLock } from "@tabler/icons-react";
import { prStateIconClass } from "@/lib/components/prStateIconClass";
import type { ProjectTaskListRow } from "../useProjectStatus";

export function LedgerTaskRow({
  task,
  onOpenTask,
}: {
  task: ProjectTaskListRow;
  onOpenTask: (numId: number) => void;
}) {
  const { numId } = task;
  const number =
    numId !== undefined ? (
      <span className="shrink-0 tabular-nums text-muted-foreground">
        #{numId}
      </span>
    ) : null;
  if (task.locked === true || numId === undefined) {
    return (
      <div className="flex h-7 items-center gap-2 text-2sm text-muted-foreground">
        {number}
        <span className="truncate">{task.title || "Locked task"}</span>
        {task.locked === true ? <IconLock size={14} aria-hidden /> : null}
      </div>
    );
  }
  return (
    <div className="-mx-1.5 flex h-7 items-center gap-2 rounded-control px-1.5 text-2sm hover:bg-surface-secondary/60">
      {/* design-check-ignore-next-line — a full-width text row; Button would force control height and padding */}
      <button
        type="button"
        onClick={() => onOpenTask(numId)}
        className="flex min-w-0 flex-1 items-center gap-2 text-left"
      >
        {number}
        <span className="truncate text-foreground">{task.title}</span>
      </button>
      {task.prUrl && task.prState ? (
        <a
          href={task.prUrl}
          target="_blank"
          rel="noreferrer"
          className="flex shrink-0 items-center gap-1 text-xs tabular-nums text-muted-foreground hover:text-foreground"
        >
          <IconGitPullRequest
            size={14}
            className={prStateIconClass(task.prState)}
            aria-hidden
          />
          {prShortLabel(task.prUrl)}
        </a>
      ) : null}
    </div>
  );
}
