import type { api } from "@eva/backend";
import {
  QUICK_TASK_SORT_FIELDS,
  QUICK_TASK_SORT_FIELD_LABELS,
  QUICK_TASK_TIME_RANGES,
  QUICK_TASK_TIME_RANGE_LABELS,
  BOARD_COLUMNS,
  BOARD_SHOWS,
  BOARD_SHOW_LABELS,
  BOARD_COLUMN_LABELS,
  clearedQuickTaskFilter,
  clearedQuickTaskFilters,
  hasActiveQuickTaskFilters,
  quickTaskFilterChips,
  toggleQuickTaskStatus,
  type QuickTaskListFilters,
} from "@eva/shared";
import {
  IconApps,
  IconClock,
  IconFileImport,
  IconFilter,
  IconSortDescending,
  IconStack2,
  IconTag,
  IconUser,
  IconX,
} from "@tabler/icons-react-native";
import { SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { OptionsTrigger, WorkViewChoices, WorkViewRow } from "@/work/WorkListOptions";
import type { WorkView } from "@/work/workViews";
import { AppChoices, type App } from "@/ui/AppFilter";
import { FilterChipsBar } from "@/ui/FilterChipsBar";
import { repoName } from "@/ui/RepoPicker";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

export function userLabel(user: User | undefined): string | undefined {
  return user?.fullName ?? user?.firstName;
}

type Page = "root" | "view" | "show" | "app" | "sort" | "user" | "statuses" | "tags" | "timeRange";

export function QuickTaskOptionsButton({
  filters,
  onChange,
  users,
  allTags,
  apps,
  onImport,
  onViewChange,
}: {
  filters: QuickTaskListFilters;
  onChange: (patch: Partial<QuickTaskListFilters>) => void;
  users: User[] | undefined;
  allTags: string[];
  apps: { repos: App[]; selected: App | undefined; onChange: (value: string) => void } | undefined;
  onImport?: () => void;
  onViewChange: (view: WorkView) => void;
}) {
  const scheme = useScheme();
  const [page, setPage] = useState<Page | null>(null);
  const pick = (patch: Partial<QuickTaskListFilters>) => {
    onChange(patch);
    setPage(null);
  };
  const userName = (id: string) => userLabel(users?.find((user) => user._id === id));

  const userFilterLabel = filters.user === "all" ? "All Users" : (userName(filters.user) ?? "User");
  const statusesLabel =
    filters.statuses.length === BOARD_COLUMNS.length ? "All Statuses" : `${filters.statuses.length} Statuses`;
  const tagsLabel =
    filters.tags.length === 0 ? "All Tags" : `${filters.tags.length} Tag${filters.tags.length > 1 ? "s" : ""}`;
  const sortLabel = `Sort: ${QUICK_TASK_SORT_FIELD_LABELS[filters.sortField]} ${filters.sortDir === "asc" ? "↑" : "↓"}`;

  const appLabel = apps?.selected ? repoName(apps.selected) : "All apps";
  const titles: Record<Page, string> = {
    root: "Board options",
    view: "View",
    show: "Show",
    app: "App",
    sort: sortLabel,
    user: userFilterLabel,
    statuses: statusesLabel,
    tags: tagsLabel,
    timeRange: QUICK_TASK_TIME_RANGE_LABELS[filters.timeRange],
  };

  const body = (() => {
    switch (page) {
      case null:
      case "root":
        return (
          <>
            <WorkViewRow view="board" onPress={() => setPage("view")} />
            <SubmenuRow icon={IconStack2} title="Show" detail={BOARD_SHOW_LABELS[filters.show]} onPress={() => setPage("show")} />
            {apps ? <SubmenuRow icon={IconApps} title="App" detail={appLabel} onPress={() => setPage("app")} /> : null}
            <MenuDivider />
            {onImport ? (
              <>
                <SheetRow
                  icon={IconFileImport}
                  title="Import from Linear"
                  onPress={() => {
                    setPage(null);
                    onImport();
                  }}
                />
                <MenuDivider />
              </>
            ) : null}
            <SubmenuRow icon={IconSortDescending} title={sortLabel} onPress={() => setPage("sort")} />
            <MenuDivider />
            <SubmenuRow icon={IconUser} title={userFilterLabel} onPress={() => setPage("user")} />
            <SubmenuRow icon={IconFilter} title={statusesLabel} onPress={() => setPage("statuses")} />
            {allTags.length > 0 ? <SubmenuRow icon={IconTag} title={tagsLabel} onPress={() => setPage("tags")} /> : null}
            <SubmenuRow
              icon={IconClock}
              title={QUICK_TASK_TIME_RANGE_LABELS[filters.timeRange]}
              onPress={() => setPage("timeRange")}
            />
            {hasActiveQuickTaskFilters(filters) ? (
              <>
                <MenuDivider />
                <SheetRow icon={IconX} title="Clear all filters" onPress={() => pick(clearedQuickTaskFilters())} />
              </>
            ) : null}
          </>
        );
      case "view":
        return (
          <WorkViewChoices
            view="board"
            onPick={(view) => {
              setPage(null);
              onViewChange(view);
            }}
          />
        );
      case "show":
        return BOARD_SHOWS.map((show) => (
          <SheetRow key={show} title={BOARD_SHOW_LABELS[show]} active={filters.show === show} onPress={() => pick({ show })} />
        ));
      case "app":
        return apps ? (
          <AppChoices
            repos={apps.repos}
            selected={apps.selected}
            onPick={(value) => {
              apps.onChange(value);
              setPage(null);
            }}
          />
        ) : null;
      case "sort":
        return (
          <>
            {QUICK_TASK_SORT_FIELDS.map((field) => (
              <SheetRow
                key={field}
                title={QUICK_TASK_SORT_FIELD_LABELS[field]}
                active={filters.sortField === field}
                onPress={() => pick({ sortField: field })}
              />
            ))}
            <MenuDivider />
            <SheetRow title="Descending ↓" active={filters.sortDir === "desc"} onPress={() => pick({ sortDir: "desc" })} />
            <SheetRow title="Ascending ↑" active={filters.sortDir === "asc"} onPress={() => pick({ sortDir: "asc" })} />
          </>
        );
      case "user":
        return (
          <>
            <SheetRow title="All Users" active={filters.user === "all"} onPress={() => pick({ user: "all" })} />
            {users && users.length > 0 ? <MenuDivider /> : null}
            {(users ?? []).map((user) => (
              <SheetRow
                key={user._id}
                title={userLabel(user) ?? "Unknown"}
                active={filters.user === user._id}
                onPress={() => pick({ user: user._id })}
              />
            ))}
          </>
        );
      case "statuses":
        return BOARD_COLUMNS.map((status) => {
          const { icon: Icon, text } = statusAppearance(status, scheme);
          return (
            <SheetRow
              key={status}
              leading={<Icon size={20} color={text} />}
              title={BOARD_COLUMN_LABELS[status]}
              active={filters.statuses.includes(status)}
              multiple
              onPress={() => onChange({ statuses: toggleQuickTaskStatus(filters.statuses, status) })}
            />
          );
        });
      case "tags":
        return allTags.map((tag) => (
          <SheetRow
            key={tag}
            title={tag}
            active={filters.tags.includes(tag)}
            multiple
            onPress={() =>
              onChange({ tags: filters.tags.includes(tag) ? filters.tags.filter((entry) => entry !== tag) : [...filters.tags, tag] })
            }
          />
        ));
      case "timeRange":
        return QUICK_TASK_TIME_RANGES.map((range) => (
          <SheetRow
            key={range}
            title={QUICK_TASK_TIME_RANGE_LABELS[range]}
            active={filters.timeRange === range}
            onPress={() => pick({ timeRange: range })}
          />
        ));
    }
  })();

  return (
    <>
      <OptionsTrigger label="Board options" onPress={() => setPage("root")} />
      <MenuSheet
        open={page !== null}
        onOpenChange={(open) => {
          if (!open) setPage(null);
        }}
        title={titles[page ?? "root"]}
        onBack={page !== null && page !== "root" ? () => setPage("root") : undefined}
      >
        {body}
      </MenuSheet>
    </>
  );
}

export function ActiveFiltersBar({
  filters,
  onChange,
  users,
}: {
  filters: QuickTaskListFilters;
  onChange: (patch: Partial<QuickTaskListFilters>) => void;
  users: User[] | undefined;
}) {
  const chips = quickTaskFilterChips(filters, {
    user: (id) => userLabel(users?.find((user) => user._id === id)),
  });
  return (
    <FilterChipsBar
      chips={chips.map((chip) => ({ key: chip.key, label: `${chip.text}${chip.person ?? ""}` }))}
      onClear={(key) => {
        const chip = chips.find((candidate) => candidate.key === key);
        if (chip) onChange(clearedQuickTaskFilter(chip.key));
      }}
      onClearAll={() => onChange(clearedQuickTaskFilters())}
    />
  );
}
