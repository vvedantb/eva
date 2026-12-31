import type { ReactNode } from "react";
import { m, AnimatePresence } from "motion/react";
import {
  Button,
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
  tokenTransition,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  ToggleSearch,
  cn,
} from "@vvedantb/ui";
import {
  IconSquareCheck,
  IconFileImport,
  IconSettings,
  IconStack2,
  IconFilter,
  IconUser,
  IconTag,
  IconSortDescending,
  IconClock,
  IconX,
} from "@vvedantb/ui/icons";
import { statusConfig } from "@/lib/components/tasks/TaskStatusBadge";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { useQuickTaskFilters } from "@/lib/components/quick-tasks/boardFilters";
import {
  BOARD_COLUMNS,
  BOARD_SHOWS,
  BOARD_SHOW_LABELS,
  QUICK_TASK_SORT_FIELDS,
  QUICK_TASK_SORT_FIELD_LABELS,
  QUICK_TASK_TIME_RANGES,
  QUICK_TASK_TIME_RANGE_LABELS,
  clearedQuickTaskFilters,
  hasActiveQuickTaskFilters,
  toggleQuickTaskStatus,
  type BoardColumn,
  type BoardShow,
  type QuickTaskSortDir,
  type QuickTaskSortField,
  type QuickTaskTimeRange,
} from "@eva/shared";

type User = FunctionReturnType<typeof api.users.listAll>[number];

const isSortField = (v: string): v is QuickTaskSortField =>
  QUICK_TASK_SORT_FIELDS.some((field) => field === v);

const SORT_DIRS = ["asc", "desc"] as const;
const isSortDir = (v: string): v is QuickTaskSortDir =>
  SORT_DIRS.some((dir) => dir === v);

const isShow = (v: string): v is BoardShow =>
  BOARD_SHOWS.some((show) => show === v);

const isTimeRange = (v: string): v is QuickTaskTimeRange =>
  QUICK_TASK_TIME_RANGES.some((range) => range === v);

interface BoardToolbarProps {
  searchQuery: string;
  onSearchChange: (v: string | null) => void;
  hasWork: boolean;
  pending: boolean;
  isSelecting: boolean;
  onStartSelecting?: () => void;
  onImport?: () => void;
  leading?: ReactNode;
  users: User[] | undefined;
  userFilter: string;
  onUserFilterChange: (v: string) => void;
  allTags: string[];
}

export function BoardToolbar({
  searchQuery,
  onSearchChange,
  hasWork,
  pending,
  isSelecting,
  onStartSelecting,
  onImport,
  users,
  userFilter,
  onUserFilterChange,
  allTags,
  leading,
}: BoardToolbarProps) {
  const userFilterLabel =
    userFilter === "all" ? (
      "All Users"
    ) : (
      <span data-pii>
        {users?.find((u) => u._id === userFilter)?.fullName ??
          users?.find((u) => u._id === userFilter)?.firstName ??
          "User"}
      </span>
    );

  const [filters, setParams] = useQuickTaskFilters();
  const { show, statuses, tags, sortField, sortDir, timeRange } = filters;
  const visibleStatuses = new Set(statuses);
  const selectedTags = new Set(tags);

  const handleStatusToggle = (status: BoardColumn) => {
    setParams({ statuses: toggleQuickTaskStatus(statuses, status) });
  };

  const handleTagToggle = (tag: string) => {
    const next = new Set(selectedTags);
    if (next.has(tag)) {
      next.delete(tag);
    } else {
      next.add(tag);
    }
    setParams({ tags: [...next] });
  };

  const hasActiveFilters = hasActiveQuickTaskFilters(filters);

  const clearAllFilters = () => {
    setParams(clearedQuickTaskFilters());
  };

  return (
    <div
      className={cn(
        "flex max-sm:min-w-0 max-sm:flex-wrap items-center max-sm:justify-end gap-1.5 sm:gap-2",
        pending && "invisible",
      )}
    >
      {leading}
      <ToggleSearch
        value={searchQuery}
        onChange={onSearchChange}
        placeholder="Search board..."
        visible={hasWork}
        variant="large"
      />
      <AnimatePresence initial={false} mode="popLayout">
        {hasWork && !isSelecting && onStartSelecting ? (
          <m.div
            key="board-select-action"
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={tokenTransition.fast}
          >
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  size="sm"
                  variant="secondary"
                  className="motion-press hover:scale-[1.01] active:scale-[0.96]"
                  onClick={onStartSelecting}
                >
                  <IconSquareCheck size={16} />
                  <span className="max-sm:sr-only">Select</span>
                </Button>
              </TooltipTrigger>
              <TooltipContent className="sm:hidden">Select</TooltipContent>
            </Tooltip>
          </m.div>
        ) : null}
      </AnimatePresence>
      {hasWork && (
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="secondary"
              className="motion-press hover:scale-[1.01] active:scale-[0.96]"
            >
              <IconSettings size={16} />
              <span className="max-sm:sr-only">Options</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            {onImport ? (
              <>
                <DropdownMenuItem onSelect={onImport}>
                  <IconFileImport size={16} className="mr-2" />
                  Import from Linear
                </DropdownMenuItem>
                <DropdownMenuSeparator />
              </>
            ) : null}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconStack2 size={16} className="mr-2" />
                Show: {BOARD_SHOW_LABELS[show]}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={show}
                  onValueChange={(v) => {
                    if (isShow(v)) setParams({ show: v });
                  }}
                >
                  {BOARD_SHOWS.map((option) => (
                    <DropdownMenuRadioItem key={option} value={option}>
                      {BOARD_SHOW_LABELS[option]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconSortDescending size={16} className="mr-2" />
                Sort: {QUICK_TASK_SORT_FIELD_LABELS[sortField]}{" "}
                {sortDir === "asc" ? "↑" : "↓"}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={sortField}
                  onValueChange={(v) => {
                    if (isSortField(v)) setParams({ sortField: v });
                  }}
                >
                  {QUICK_TASK_SORT_FIELDS.map((f) => (
                    <DropdownMenuRadioItem key={f} value={f}>
                      {QUICK_TASK_SORT_FIELD_LABELS[f]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
                <DropdownMenuSeparator />
                <DropdownMenuRadioGroup
                  value={sortDir}
                  onValueChange={(v) => {
                    if (isSortDir(v)) setParams({ sortDir: v });
                  }}
                >
                  <DropdownMenuRadioItem value="desc">
                    Descending ↓
                  </DropdownMenuRadioItem>
                  <DropdownMenuRadioItem value="asc">
                    Ascending ↑
                  </DropdownMenuRadioItem>
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconUser size={16} className="mr-2" />
                {userFilterLabel}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={userFilter}
                  onValueChange={onUserFilterChange}
                >
                  <DropdownMenuRadioItem value="all">
                    All Users
                  </DropdownMenuRadioItem>
                  {users && users.length > 0 && (
                    <>
                      <DropdownMenuSeparator />
                      {users.map((u) => (
                        <DropdownMenuRadioItem key={u._id} value={u._id}>
                          <span data-pii>
                            {u.fullName ?? u.firstName ?? "Unknown"}
                          </span>
                        </DropdownMenuRadioItem>
                      ))}
                    </>
                  )}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconFilter size={16} className="mr-2" />
                {visibleStatuses.size === BOARD_COLUMNS.length
                  ? "All Statuses"
                  : `${visibleStatuses.size} Statuses`}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {BOARD_COLUMNS.map((s) => {
                  const cfg = statusConfig[s];
                  return (
                    <DropdownMenuCheckboxItem
                      key={s}
                      checked={visibleStatuses.has(s)}
                      onCheckedChange={() => handleStatusToggle(s)}
                      onSelect={(e) => e.preventDefault()}
                    >
                      <cfg.icon size={16} className={cfg.text + " mr-2"} />
                      <span className={cfg.text}>{cfg.label}</span>
                    </DropdownMenuCheckboxItem>
                  );
                })}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {allTags.length > 0 && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <IconTag size={16} className="mr-2" />
                  {selectedTags.size === 0
                    ? "All Tags"
                    : `${selectedTags.size} Tag${selectedTags.size > 1 ? "s" : ""}`}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {allTags.map((tag) => (
                    <DropdownMenuCheckboxItem
                      key={tag}
                      checked={selectedTags.has(tag)}
                      onCheckedChange={() => handleTagToggle(tag)}
                      onSelect={(e) => e.preventDefault()}
                    >
                      {tag}
                    </DropdownMenuCheckboxItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <IconClock size={16} className="mr-2" />
                {QUICK_TASK_TIME_RANGE_LABELS[timeRange]}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                <DropdownMenuRadioGroup
                  value={timeRange}
                  onValueChange={(v) => {
                    if (isTimeRange(v)) setParams({ timeRange: v });
                  }}
                >
                  {QUICK_TASK_TIME_RANGES.map((r) => (
                    <DropdownMenuRadioItem key={r} value={r}>
                      {QUICK_TASK_TIME_RANGE_LABELS[r]}
                    </DropdownMenuRadioItem>
                  ))}
                </DropdownMenuRadioGroup>
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {hasActiveFilters && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={clearAllFilters}>
                  <IconX size={16} className="mr-2" />
                  Clear all filters
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </div>
  );
}
