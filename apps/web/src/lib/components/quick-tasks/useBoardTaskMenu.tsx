import { useState, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { useQuery } from "convex-helpers/react/cache/hooks";
import type { FunctionReturnType } from "convex/server";
import { api, type Id } from "@eva/backend";
import type { QuickTaskPageRow as Task } from "@eva/shared/quickTaskColumns";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuTrigger,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from "@vvedantb/ui";
import { usePerAppRows } from "@/lib/hooks/usePerAppQueries";
import type { TaskPlacement } from "./taskPlacement";
import { TaskCardMenuItems } from "./_components/TaskCardMenuItems";
import { useTaskMenu } from "./_components/useTaskMenu";

type Project = FunctionReturnType<typeof api.projects.list>[number];

/** The attribute a card root carries (`QuickTaskCard`) so the board menu finds its task. */
const TASK_MENU_ID_ATTRIBUTE = "data-task-id";

type ActiveMenu =
  | { taskId: Id<"agentTasks">; via: "context" }
  | {
      taskId: Id<"agentTasks">;
      via: "kebab";
      open: boolean;
      anchor: DOMRect;
      button: HTMLElement;
    };

function taskIdAt(target: EventTarget): string | null {
  if (!(target instanceof Element)) return null;
  return target.closest(`[${TASK_MENU_ID_ATTRIBUTE}]`)?.getAttribute(TASK_MENU_ID_ATTRIBUTE) ?? null;
}

/**
 * One task menu for a whole quick-task board or list: a single right-click
 * menu around the board, a single kebab dropdown and a single set of Archive
 * and Move dialogs, all for the task the user last opened a menu on. A board
 * renders dozens of cards; giving each its own menu roots, mutation hooks and
 * dialogs cost more than drawing the cards themselves.
 *
 * `wrap` puts the right-click menu around the board. Cards carry
 * `TASK_MENU_ID_ATTRIBUTE`; a right-click or long-press elsewhere (an empty
 * area, a draft row with its own menu) is left alone. `openKebab` opens the
 * dropdown under a card's "…" button.
 */
export function useBoardTaskMenu({
  tasks,
  placement,
  archived,
}: {
  tasks: readonly Task[];
  placement: TaskPlacement;
  archived: boolean;
}) {
  const [active, setActive] = useState<ActiveMenu | null>(null);
  const taskById = (id: string) => tasks.find((task) => task._id === id);

  const onContextMenu = (event: MouseEvent) => {
    const task = event.defaultPrevented ? undefined : taskById(taskIdAt(event.target) ?? "");
    if (task === undefined) {
      event.stopPropagation();
      return;
    }
    setActive({ taskId: task._id, via: "context" });
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.pointerType === "mouse") return;
    const task = taskById(taskIdAt(event.target) ?? "");
    if (task === undefined) {
      event.stopPropagation();
      return;
    }
    setActive({ taskId: task._id, via: "context" });
  };

  const activeTask = active ? taskById(active.taskId) : undefined;
  const menu =
    active && activeTask ? (
      <ActiveTaskMenu
        key={active.taskId}
        task={activeTask}
        active={active}
        placement={placement}
        archived={archived}
        onKebabOpenChange={(open) =>
          setActive((prev) => (prev?.via === "kebab" ? { ...prev, open } : prev))
        }
      />
    ) : null;

  return {
    openKebab: (taskId: Id<"agentTasks">, button: HTMLElement) =>
      setActive({
        taskId,
        via: "kebab",
        open: true,
        anchor: button.getBoundingClientRect(),
        button,
      }),
    wrap: (board: ReactNode) => (
      <ContextMenu>
        <ContextMenuTrigger asChild>
          <div className="contents">
            <div
              className="contents"
              onContextMenu={onContextMenu}
              onPointerDown={onPointerDown}
            >
              {board}
            </div>
          </div>
        </ContextMenuTrigger>
        {menu && placement.scopeCard && activeTask
          ? placement.scopeCard(activeTask, menu)
          : menu}
      </ContextMenu>
    ),
  };
}

function ActiveTaskMenu({
  task,
  active,
  placement,
  archived,
  onKebabOpenChange,
}: {
  task: Task;
  active: ActiveMenu;
  placement: TaskPlacement;
  archived: boolean;
  onKebabOpenChange: (open: boolean) => void;
}) {
  const groupedCodebases = useQuery(api.githubRepos.listGroupedByCodebase);
  const users = useQuery(api.users.listAll);
  const currentUserId = useQuery(api.auth.me);
  const projects = usePerAppRows<Project>(
    api.projects.list,
    "projects",
    placement.repoIds,
  );
  const { menuProps, dialogs } = useTaskMenu({
    id: task._id,
    title: task.title,
    status: task.status,
    href: placement.hrefFor(task),
    showOpenInNewTab: true,
    assignedTo: task.assignedTo,
    projectId: task.projectId,
    repoId: task.repoId,
    groupedCodebases: groupedCodebases ?? undefined,
    users: users ?? undefined,
    currentUserId: currentUserId ?? undefined,
    projects: projects ?? undefined,
    archived,
  });

  return (
    <>
      {active.via === "context" ? (
        <ContextMenuContent onClick={(e) => e.stopPropagation()}>
          <TaskCardMenuItems variant="context" {...menuProps} />
        </ContextMenuContent>
      ) : (
        <DropdownMenu open={active.open} onOpenChange={onKebabOpenChange}>
          <DropdownMenuTrigger asChild>
            <span
              aria-hidden
              className="pointer-events-none fixed"
              style={{
                left: active.anchor.left,
                top: active.anchor.top,
                width: active.anchor.width,
                height: active.anchor.height,
              }}
            />
          </DropdownMenuTrigger>
          <DropdownMenuContent
            align="end"
            onClick={(e) => e.stopPropagation()}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              active.button.focus();
            }}
          >
            <TaskCardMenuItems variant="dropdown" {...menuProps} />
          </DropdownMenuContent>
        </DropdownMenu>
      )}
      {dialogs}
    </>
  );
}
