import { formatEntityNumLabel } from "@eva/shared";
import { PROJECT_FIXED_TAB_LABEL } from "@eva/shared/projectView";
import {
  ChatTab,
  ChatTabAddButton,
  ChatTabStrip,
} from "./ChatTabs";
import type { ProjectTaskTabRow } from "./useProjectTaskTabs";

/**
 * The selected tab: the overview, Eva, a task tab's number, or none (a
 * task's full page).
 */
export type ProjectChatTabSelection = "overview" | "eva" | number | null;

/**
 * The project's tab row: Project (the overview) and Eva (the coordinator)
 * first and never closed, then the open task tabs, each with ✕ and the
 * running mark while its task works, then `+` (New task: Eva's tab with her
 * composer focused, `onAskEva`). An archived project has no `+`.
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
  return (
    <div className="flex min-w-0 shrink-0 items-center">
      <div className="flex shrink-0 items-center gap-1 pb-1.5 pl-2">
        <ChatTab
          selected={selected === "overview"}
          running={false}
          label={PROJECT_FIXED_TAB_LABEL.overview}
          onSelect={onSelectOverview}
        />
        <ChatTab
          selected={selected === "eva"}
          running={evaRunning}
          unread={evaUnread && selected !== "eva"}
          label={PROJECT_FIXED_TAB_LABEL.eva}
          onSelect={() => onSelect(null)}
        />
      </div>
      <ChatTabStrip label="Task chats" className="min-w-0 flex-1 pl-1">
        {rows.map(({ numId, row, running }) => {
          const numLabel = formatEntityNumLabel({ numId });
          return (
            <ChatTab
              key={row._id}
              selected={numId === selected}
              running={running}
              hint={row.title}
              label={
                <>
                  <span className="font-mono tabular-nums text-muted-foreground">
                    {numLabel}
                  </span>{" "}
                  {row.title}
                </>
              }
              onSelect={() => onSelect(numId)}
              onClose={() => onClose(numId)}
              closeLabel={`Close ${numLabel ?? "task"}`}
              narrow
            />
          );
        })}
        {isArchived ? null : (
          <ChatTabAddButton
            label="New task"
            tooltip="New task"
            onClick={onAskEva}
          />
        )}
      </ChatTabStrip>
    </div>
  );
}
