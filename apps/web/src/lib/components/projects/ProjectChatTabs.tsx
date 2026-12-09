import type { ReactNode } from "react";
import { formatEntityNumLabel } from "@eva/shared";
import { PROJECT_FIXED_TAB_LABEL } from "@eva/shared/projectView";
import {
  LoadingState,
  Tabs,
  TabsList,
  TabsTrigger,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  UnreadDot,
} from "@vvedantb/ui";
import { IconPlus, IconX } from "@tabler/icons-react";
import type { ProjectTaskTabRow } from "./useProjectTaskTabs";

/**
 * The selected tab: the overview, Eva, a task tab's number, or none (a
 * task's full page).
 */
export type ProjectChatTabSelection = "overview" | "eva" | number | null;

const OVERVIEW_VALUE = "overview";
const EVA_VALUE = "eva";

function taskValue(numId: number) {
  return `task-${numId}`;
}

function tabsValue(selected: ProjectChatTabSelection) {
  if (selected === null) return "";
  return typeof selected === "number" ? taskValue(selected) : selected;
}

/**
 * The project's tab row, on the UI kit's pill tabs: Project (the overview)
 * and Eva (the coordinator) first and never closed, then the open task tabs,
 * each with ✕ and the running mark while its task works, then `+` (New task:
 * Eva's tab with her composer focused, `onAskEva`). An archived project has
 * no `+`. The row scrolls sideways; the selected tab scrolls into view.
 */
export function ProjectChatTabs({
  rows,
  selected,
  evaRunning,
  evaUnread,
  isArchived,
  onSelectOverview,
  onSelect,
  onClose,
  onAskEva,
}: {
  rows: ReadonlyArray<ProjectTaskTabRow>;
  selected: ProjectChatTabSelection;
  evaRunning: boolean;
  evaUnread: boolean;
  isArchived: boolean;
  onSelectOverview: () => void;
  onSelect: (numId: number | null) => void;
  onClose: (numId: number) => void;
  onAskEva: () => void;
}) {
  const value = tabsValue(selected);
  return (
    <Tabs
      value={value}
      onValueChange={(next) => {
        if (next === OVERVIEW_VALUE) return onSelectOverview();
        if (next === EVA_VALUE) return onSelect(null);
        const row = rows.find(({ numId }) => taskValue(numId) === next);
        if (row) onSelect(row.numId);
      }}
      className="flex min-w-0 shrink-0 items-center gap-1 px-2 pb-1.5"
    >
      <TabsList
        size="sm"
        aria-label="Project tabs"
        className="min-w-0 flex-nowrap justify-start overflow-x-auto scrollbar-thin"
      >
        <ProjectTab value={OVERVIEW_VALUE} selected={value}>
          {PROJECT_FIXED_TAB_LABEL.overview}
        </ProjectTab>
        <ProjectTab value={EVA_VALUE} selected={value} running={evaRunning}>
          {PROJECT_FIXED_TAB_LABEL.eva}
          <UnreadDot show={evaUnread && selected !== "eva"} />
        </ProjectTab>
        {rows.map(({ numId, row, running }) => {
          const numLabel = formatEntityNumLabel({ numId });
          return (
            <div key={row._id} className="relative flex shrink-0 items-center">
              <ProjectTab
                value={taskValue(numId)}
                selected={value}
                running={running}
                title={row.title}
                className="max-w-44"
              >
                <span className="truncate">
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {numLabel}
                  </span>{" "}
                  {row.title}
                </span>
                <span aria-hidden className="w-4 shrink-0" />
              </ProjectTab>
              <button
                type="button"
                aria-label={`Close ${numLabel ?? "task"}`}
                className="motion-press absolute right-1 flex size-5 items-center justify-center rounded-control text-muted-foreground hover:bg-surface-secondary hover:text-foreground active:scale-[0.92]"
                onClick={() => onClose(numId)}
              >
                <IconX className="size-3.5" />
              </button>
            </div>
          );
        })}
      </TabsList>
      {isArchived ? null : (
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              aria-label="New task"
              className="motion-press flex size-7 shrink-0 items-center justify-center rounded-full text-muted-foreground hover:bg-surface-secondary/80 hover:text-foreground active:scale-[0.92]"
              onClick={onAskEva}
            >
              <IconPlus className="size-4" />
            </button>
          </TooltipTrigger>
          <TooltipContent>New task</TooltipContent>
        </Tooltip>
      )}
    </Tabs>
  );
}

/** One kit pill tab, with the Drive mark while its chat works. */
function ProjectTab({
  value,
  selected,
  running = false,
  title,
  className,
  children,
}: {
  value: string;
  selected: string;
  running?: boolean;
  title?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <TabsTrigger
      value={value}
      title={title}
      className={className}
      ref={
        value === selected
          ? (el) => {
              el?.scrollIntoView({ block: "nearest", inline: "nearest" });
            }
          : undefined
      }
    >
      {running ? (
        <span className="flex shrink-0 items-center" title="Working">
          <LoadingState label="Working" variant="Drive" size="sm" iconOnly />
        </span>
      ) : null}
      {children}
    </TabsTrigger>
  );
}
