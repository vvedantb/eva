import { Button, EmptyState } from "@vvedantb/ui";
import { IconLayoutKanban, IconPlus } from "@tabler/icons-react";
import type { BoardShow } from "@eva/shared";

const EMPTY: Record<BoardShow, { none: string; noMatch: string }> = {
  all: { none: "No work yet", noMatch: "No matching work" },
  projects: { none: "No projects yet", noMatch: "No matching projects" },
  sessions: { none: "No sessions", noMatch: "No matching sessions" },
};

export function BoardEmpty({
  show,
  isFiltered,
  onClearFilters,
  onNewSession,
  onNewProject,
}: {
  show: BoardShow;
  isFiltered: boolean;
  onClearFilters: () => void;
  onNewSession: () => void;
  onNewProject: () => void;
}) {
  return (
    <EmptyState.Root enter={!isFiltered}>
      <EmptyState.Icon icon={IconLayoutKanban} size={24} />
      <EmptyState.Title>
        {isFiltered ? EMPTY[show].noMatch : EMPTY[show].none}
      </EmptyState.Title>
      <EmptyState.Actions>
        {isFiltered ? (
          <Button size="sm" onClick={onClearFilters} className="mt-6">
            Clear filters
          </Button>
        ) : (
          <Button
            size="sm"
            onClick={show === "projects" ? onNewProject : onNewSession}
            className="mt-6"
          >
            <IconPlus size={16} />
            {show === "projects" ? "New project" : "New session"}
          </Button>
        )}
      </EmptyState.Actions>
    </EmptyState.Root>
  );
}
