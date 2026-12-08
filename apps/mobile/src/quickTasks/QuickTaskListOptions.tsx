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
import type { RailView } from "@eva/shared/railView";
import {
  IconApps,
  IconClock,
  IconFileImport,
  IconFilter,
  IconSortDescending,
  IconTag,
  IconUser,
  IconUserCheck,
  IconX,
} from "@tabler/icons-react-native";
import { SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import type { FunctionReturnType } from "convex/server";
import { useState } from "react";
import { SessionsOptionsTrigger, SessionViewChoices, SessionViewRow } from "@/sessions/SessionListOptions";
import { AppChoices, type App } from "@/ui/AppFilter";
import { FilterChipsBar } from "@/ui/FilterChipsBar";
import { repoName } from "@/ui/RepoPicker";
import { statusAppearance } from "@/quickTasks/statusAppearance";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

/** The web menus' name for a teammate: the full name, else the first name. */
export function userLabel(user: User | undefined): string | undefined {
  return user?.fullName ?? user?.firstName;
}

type Page = "root" | "view" | "app" | "sort" | "user" | "assignee" | "statuses" | "tags" | "timeRange";

/**
 * The Board's options and filters as the Sessions header button and a
 * bottom sheet (the web Quick Tasks Options menu plus its app filter), with
 * a page per web submenu: View (List or Board), App ("All apps" or one
 * app), Import from Linear (one app), Sort, Created by, Code reviewer,
 * Statuses, Tags (when there are any) and the time range, then "Clear all
 * filters" when a filter is on. A radio pick closes the sheet, as the web
 * menu closes; a status or tag toggle keeps it open.
 */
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
  onViewChange: (view: RailView) => void;
}) {
  const scheme = useScheme();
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

  const appLabel = apps?.selected ? repoName(apps.selected) : "All apps";
  const titles: Record<Page, string> = {
    root: "Sessions options",
    view: "View",
    app: "App",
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
            <SessionViewRow view="board" onPress={() => setPage("view")} />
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
      case "view":
        return (
          <SessionViewChoices
            view="board"
            onPick={(view) => {
              setPage(null);
              onViewChange(view);
            }}
          />
        );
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
    <>
      <SessionsOptionsTrigger onPress={() => setPage("root")} />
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
