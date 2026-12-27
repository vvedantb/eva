import type { Id } from "@eva/backend";
import {
  boardCards,
  boardMove,
  boardReviewGroups,
  type BoardCard,
  type BoardColumn,
} from "@eva/shared";
import {
  quickTaskColumnSize,
  quickTaskCountLabel,
  type QuickTaskPageRow,
} from "@eva/shared/quickTaskColumns";
import type { AppProjectRow } from "@eva/shared/workRows";
import { Button, ConfirmSkipHint, skipConfirmTitle, Spinner, toast } from "@vvedantb/ui";
import { IconPlayerPlay } from "@tabler/icons-react";
import { useLocalStorage } from "usehooks-ts";
import { BoardSectionHeader } from "@/lib/components/kanban/BoardSectionHeader";
import type { KanbanGroup } from "@/lib/components/kanban/columnRows";
import { KanbanBoard } from "@/lib/components/kanban/KanbanBoard";
import { ReviewGroupHeader } from "@/lib/components/kanban/ReviewGroupHeader";
import type { ProjectPlacement } from "@/lib/components/projects/projectPlacement";
import { useSetProjectCompleted } from "@/lib/components/projects/useSetProjectCompleted";
import {
  useQuickTaskFilters,
  useQuickTaskTodoDrafts,
  type QuickTaskColumns,
} from "@/lib/components/quick-tasks/boardFilters";
import { ColumnLoadingMore } from "@/lib/components/quick-tasks/ColumnLoadingMore";
import { QuickTaskDraftRow } from "@/lib/components/quick-tasks/QuickTaskDraftRow";
import { RunAllDialog } from "@/lib/components/quick-tasks/RunAllDialog";
import type { TaskPlacement } from "@/lib/components/quick-tasks/taskPlacement";
import { useBoardTaskMenu } from "@/lib/components/quick-tasks/useBoardTaskMenu";
import type { ListSelection } from "@/lib/components/quick-tasks/useListSelection";
import { useQuickTaskBoardActions } from "@/lib/components/quick-tasks/useQuickTaskBoardActions";
import { BoardProjectCard, BoardSessionCard, type CardSelection } from "./BoardCards";
import { useBoardPeople } from "./useBoardPeople";

type Card = BoardCard<QuickTaskPageRow, AppProjectRow>;

/** What Select mode picks. The Board selects one kind at a time, because each kind has its own bulk actions. */
export type BoardSelecting =
  | { kind: "none" }
  | { kind: "sessions"; selection: ListSelection<Id<"sessions">> }
  | { kind: "projects"; selection: ListSelection<Id<"projects">> };

interface WorkBoardProps {
  columns: QuickTaskColumns;
  projects: AppProjectRow[];
  selecting: BoardSelecting;
  placement: TaskPlacement;
  projectPlacement: ProjectPlacement;
  onArchiveProject: (id: Id<"projects">, title: string) => void;
}

/** The Board's four columns. Projects lead each column; drafts and sessions follow, under foldable headings when a column has both. */
export function WorkBoard({
  columns,
  projects,
  selecting,
  placement,
  projectPlacement,
  onArchiveProject,
}: WorkBoardProps) {
  const { viewerId, nameOf } = useBoardPeople();
  const [{ statuses }] = useQuickTaskFilters();
  const drafts = useQuickTaskTodoDrafts(placement.repoIds);
  const [folded, setFolded] = useLocalStorage<string[]>("eva.boardFolded", []);
  const toggleFold = (key: string) =>
    setFolded((keys) =>
      keys.includes(key)
        ? keys.filter((entry) => entry !== key)
        : [...keys, key],
    );
  const sessions = columns.tasks ?? [];
  const cards: Card[] = boardCards(projects, sessions);
  const sessionMenu = useBoardTaskMenu({ tasks: sessions, placement });
  const setProjectCompleted = useSetProjectCompleted();
  const { changeStatus, showRunAll, isRunningAll, requestRunAll, runAllDialog } =
    useQuickTaskBoardActions(sessions);

  const groupsOf = (column: BoardColumn): KanbanGroup<Card>[] => {
    if (column === "in_review") {
      return boardReviewGroups(cards, viewerId).map((group) => {
        const key = `in_review:waiting-on-${group.userId}`;
        const open = !folded.includes(key);
        return {
          key: `waiting-on-${group.userId}`,
          items: open ? group.rows : [],
          header: (
            <ReviewGroupHeader
              group={group}
              viewerId={viewerId}
              nameOf={nameOf}
              open={open}
              onToggle={() => toggleFold(key)}
            />
          ),
        };
      });
    }
    const shown = cards.filter((card) => card.column === column);
    const projectCards = shown.filter((card) => card.kind === "project");
    const sessionCards = shown.filter((card) => card.kind === "session");
    const draftRows = column === "todo" ? drafts : [];
    const sessionSize = quickTaskColumnSize(
      columns.count(column),
      columns.column(column).rows.length,
      draftRows.length,
    );
    const split = projectCards.length > 0 && sessionSize.count > 0;
    const heading = (kind: "projects" | "sessions", count: string) => {
      const key = `${column}:${kind}`;
      return (
        <BoardSectionHeader
          label={kind === "projects" ? "Projects" : "Sessions"}
          count={count}
          open={!folded.includes(key)}
          onToggle={() => toggleFold(key)}
        />
      );
    };
    const projectsOpen = !split || !folded.includes(`${column}:projects`);
    const sessionsOpen = !split || !folded.includes(`${column}:sessions`);
    const draftNodes = draftRows.map((draft) => (
      <div key={draft._id} className="pb-1.5">
        <QuickTaskDraftRow
          id={draft._id}
          repoId={draft.repoId}
          title={draft.title}
          description={draft.description}
        />
      </div>
    ));
    return [
      {
        key: "projects",
        items: projectsOpen ? projectCards : [],
        header: split
          ? heading("projects", String(projectCards.length))
          : undefined,
      },
      {
        key: "sessions",
        items: sessionsOpen ? sessionCards : [],
        header:
          split || draftNodes.length > 0 ? (
            <>
              {split
                ? heading("sessions", quickTaskCountLabel(sessionSize))
                : null}
              {sessionsOpen ? draftNodes : null}
            </>
          ) : undefined,
      },
    ];
  };

  const columnSize = (column: BoardColumn) => {
    const projectCount = cards.filter(
      (card) => card.kind === "project" && card.column === column,
    ).length;
    return quickTaskColumnSize(
      columns.count(column),
      columns.column(column).rows.length,
      projectCount + (column === "todo" ? drafts.length : 0),
    );
  };

  const handleMove = async (card: Card, target: BoardColumn) => {
    const move = boardMove(card, target);
    if (move.kind === "refused") toast.info(move.reason);
    if (move.kind === "session" && card.kind === "session") {
      await changeStatus(card.session._id, move.status);
    }
    if (move.kind === "project" && card.kind === "project") {
      await setProjectCompleted(card.row.project._id, move.completed);
    }
  };

  function cardSelection<T extends "sessions" | "projects">(
    selection: ListSelection<Id<T>>,
    id: Id<T>,
    orderedIds: Id<T>[],
  ): CardSelection {
    return {
      isSelected: selection.selectedIds.has(id),
      onToggle: ({ shiftKey }) =>
        selection.toggle(id, { range: shiftKey, orderedIds }),
    };
  }

  const columnCards = (column: BoardColumn) =>
    groupsOf(column).flatMap((group) => group.items);

  const renderCard = (card: Card) => {
    if (card.kind === "project") {
      const { project } = card.row;
      const view = (
        <BoardProjectCard
          row={card.row}
          column={card.column}
          placement={projectPlacement}
          onArchive={() => onArchiveProject(project._id, project.title)}
          selection={
            selecting.kind === "projects"
              ? cardSelection(
                  selecting.selection,
                  project._id,
                  columnCards(card.column).flatMap((other) =>
                    other.kind === "project" ? [other.row.project._id] : [],
                  ),
                )
              : undefined
          }
        />
      );
      return selecting.kind === "sessions" ? (
        <div inert className="opacity-50">
          {view}
        </div>
      ) : (
        view
      );
    }
    const { session } = card;
    return (
      <BoardSessionCard
        session={session}
        placement={placement}
        onOpenMenu={(button) => sessionMenu.openKebab(session._id, button)}
        selection={
          selecting.kind === "sessions"
            ? cardSelection(
                selecting.selection,
                session._id,
                columnCards(card.column).flatMap((other) =>
                  other.kind === "session" ? [other.session._id] : [],
                ),
              )
            : undefined
        }
      />
    );
  };

  return (
    <>
      {sessionMenu.wrap(
        <KanbanBoard
          scrollKey={placement.scrollKey}
          items={cards}
          visibleColumns={new Set<BoardColumn>(statuses)}
          columnGroups={groupsOf}
          onMove={handleMove}
          fillHeight
          columnCount={columnSize}
          onColumnEndReached={(column) => {
            const sessionsHidden =
              folded.includes(`${column}:sessions`) &&
              cards.some(
                (card) => card.column === column && card.kind === "project",
              );
            if (!sessionsHidden) columns.column(column).loadMore();
          }}
          columnFooter={(column) => (
            <ColumnLoadingMore status={columns.column(column).status} />
          )}
          columnExtra={(column) =>
            column === "todo" &&
            showRunAll &&
            placement.oneAppActions !== false ? (
              <Button
                size="sm"
                title={skipConfirmTitle("Run All")}
                onClick={requestRunAll}
                disabled={isRunningAll}
              >
                {isRunningAll ? (
                  <Spinner size="sm" />
                ) : (
                  <IconPlayerPlay size={14} />
                )}
                Run All
                <ConfirmSkipHint />
              </Button>
            ) : null
          }
          renderCard={renderCard}
          renderOverlay={renderCard}
        />,
      )}
      <RunAllDialog {...runAllDialog} />
    </>
  );
}
