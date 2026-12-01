import type { api } from "@eva/backend";
import {
  QUICK_TASK_SORT_FIELDS,
  QUICK_TASK_SORT_FIELD_LABELS,
  QUICK_TASK_TIME_RANGES,
  QUICK_TASK_TIME_RANGE_LABELS,
  TASK_STATUSES,
  TASK_STATUS_LABELS,
  clearedQuickTaskFilter,
  clearedQuickTaskFilters,
  hasActiveQuickTaskFilters,
  quickTaskFilterChips,
  toggleQuickTaskStatus,
  type QuickTaskListFilters,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  IconClock,
  IconFileImport,
  IconFilter,
  IconSettings,
  IconSortDescending,
  IconTag,
  IconUser,
  IconUserCheck,
  IconX,
} from "@tabler/icons-react-native";
import { SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { SearchInput } from "@vvedantb/native-ui/search-input";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { FilterChipsBar } from "@/ui/FilterChipsBar";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

/** The web menus' name for a teammate: the full name, else the first name. */
export function userLabel(user: User | undefined): string | undefined {
  return user?.fullName ?? user?.firstName;
}

type Page = "root" | "sort" | "user" | "assignee" | "statuses" | "tags" | "timeRange";

/**
 * The web Quick Tasks toolbar at phone width: the search field ("Search
 * tasks...") and the Options menu, as a bottom sheet with a page per web
 * submenu: Sort, Created by, Code reviewer, Statuses, Tags (when
 * there are any) and the time range, then "Clear all filters" when a filter
 * is on. A radio pick closes the sheet, as the web menu closes; a status or
 * tag toggle keeps it open. "Import from Linear" stays on the web.
 */
export function QuickTaskToolbar({
  filters,
  onChange,
  users,
  allTags,
  onImport,
}: {
  filters: QuickTaskListFilters;
  onChange: (patch: Partial<QuickTaskListFilters>) => void;
  users: User[] | undefined;
  allTags: string[];
  onImport?: () => void;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const [page, setPage] = useState<Page | null>(null);
  const pick = (patch: Partial<QuickTaskListFilters>) => {
    onChange(patch);
    setPage(null);
  };
  const userName = (id: string) => userLabel(users?.find((user) => user._id === id));
  const reviewers = (users ?? []).filter((user) => user.role === "dev");

  const userFilterLabel = filters.user === "all" ? "All Users" : (userName(filters.user) ?? "User");
  const assigneeLabel =
    filters.assignee === "all"
      ? "All Code Reviewers"
      : filters.assignee === "unassigned"
        ? "Unassigned"
        : (userName(filters.assignee) ?? "Code Reviewer");
  const statusesLabel =
    filters.statuses.length === TASK_STATUSES.length ? "All Statuses" : `${filters.statuses.length} Statuses`;
  const tagsLabel =
    filters.tags.length === 0 ? "All Tags" : `${filters.tags.length} Tag${filters.tags.length > 1 ? "s" : ""}`;
  const sortLabel = `Sort: ${QUICK_TASK_SORT_FIELD_LABELS[filters.sortField]} ${filters.sortDir === "asc" ? "↑" : "↓"}`;

  const titles: Record<Page, string> = {
    root: "Options",
    sort: sortLabel,
    user: userFilterLabel,
    assignee: assigneeLabel,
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
            <SubmenuRow icon={IconUserCheck} title={assigneeLabel} onPress={() => setPage("assignee")} />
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
      case "assignee":
        return (
          <>
            <SheetRow
              title="All Code Reviewers"
              active={filters.assignee === "all"}
              onPress={() => pick({ assignee: "all" })}
            />
            <SheetRow
              title="Unassigned"
              active={filters.assignee === "unassigned"}
              onPress={() => pick({ assignee: "unassigned" })}
            />
            {reviewers.length > 0 ? <MenuDivider /> : null}
            {reviewers.map((user) => (
              <SheetRow
                key={user._id}
                title={userLabel(user) ?? "Unknown"}
                active={filters.assignee === user._id}
                onPress={() => pick({ assignee: user._id })}
              />
            ))}
          </>
        );
      case "statuses":
        return TASK_STATUSES.map((status) => {
          const { icon: Icon, text } = statusAppearance(status, scheme);
          return (
            <SheetRow
              key={status}
              leading={<Icon size={20} color={text} />}
              title={TASK_STATUS_LABELS[status]}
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
    <View className="flex-row items-center gap-1.5 px-4 pb-2">
      <View className="min-w-0 flex-1">
        <SearchInput
          size="md"
          value={filters.q}
          onChange={(q) => onChange({ q })}
          label="Search tasks"
          placeholder="Search tasks..."
          returnKeyType="search"
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Options"
        accessibilityState={{ expanded: page !== null }}
        onPress={() => setPage("root")}
        hitSlop={2}
        className="h-10 w-10 items-center justify-center rounded-full active:opacity-70"
        style={{ backgroundColor: theme.secondary }}
      >
        <IconSettings size={16} color={theme.secondaryForeground} />
      </Pressable>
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
    </View>
  );
}

/** The web `ActiveFiltersBar` for the quick-task filters (`FilterChipsBar`). */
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
