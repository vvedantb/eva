import { api } from "@eva/backend";
import { usePerAppRows } from "@eva/shared/appFilter";
import {
  PROJECT_LIST_DEFAULTS,
  PROJECT_SORT_FIELDS,
  PROJECT_SORT_FIELD_LABELS,
  clearedProjectFilter,
  clearedProjectFilters,
  projectFilterChips,
  searchAndSortProjects,
  toggleHiddenProjectPhase,
  type ProjectListFilters,
} from "@eva/shared";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  PROJECT_LIST_GROUPINGS,
  PROJECT_LIST_GROUPING_LABELS,
  PROJECT_STAGES,
  PROJECT_STAGE_LABELS,
  type ProjectListGrouping,
} from "@eva/shared/projectView";
import { z } from "zod";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconFilter, IconLayoutKanban, IconLayoutList, IconPlus, IconSettings, IconSortDescending, IconX } from "@tabler/icons-react-native";
import { Button, EmptyState, SheetRow, SkeletonList, SkeletonRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { SearchInput } from "@vvedantb/native-ui/search-input";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, View } from "react-native";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import { useProjectActions } from "@/projects/useProjectActions";
import { FilterChipsBar } from "@/ui/FilterChipsBar";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { ProjectsAppList, type ProjectListRow, type ProjectStatusRow } from "@/projects/ProjectsAppList";
import { AppSection, appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { useScheme } from "@/ui/theme";

type StageListFilters = Omit<ProjectListFilters, "hiddenPhases"> & { hiddenPhases: ProjectStage[] };

const STAGE_LIST_DEFAULTS: StageListFilters = { ...PROJECT_LIST_DEFAULTS, hiddenPhases: [] };

const projectsGrouping = persistedStore<ProjectListGrouping>("projectsGroupBy", "app", jsonParser(z.enum(PROJECT_LIST_GROUPINGS)));


/** The new-project screen, on the app the filter picked (else the screen's own pick), as the web "New Project". */
export function useProjectRepo() {
  const router = useRouter();
  const { selected } = useAppFilter();
  return {
    openNew: () => router.push(selected ? { pathname: "/project/new", params: { repoId: selected._id } } : "/project/new"),
  };
}

/**
 * The phone Projects section, as the web Projects sidebar: search and the
 * Options sheet (sort, Group by, stages) with "Filtered by" chips, then the
 * compact project list grouped by app or stage (`ProjectsAppList`). A long
 * press on a row opens the project menu (`useProjectActions`).
 */
export function ProjectsSection() {
  return (
    <AppSection icon={IconLayoutKanban} placeholder={<ProjectPlaceholders />}>
      {(filter) => <ProjectsList apps={filter.apps} repos={filter.repos ?? []} />}
    </AppSection>
  );
}

function ProjectsList({ apps, repos }: { apps: App[]; repos: App[] }) {
  const { openNew } = useProjectRepo();
  const scheme = useScheme();
  const repoIds = appIds(apps);
  const projects = usePerAppRows<ProjectListRow>(api.projects.list, "projects", repoIds);
  const statusRows = usePerAppRows<ProjectStatusRow>(api.projects.listStatusesForRepo, "project-statuses", repoIds);
  const archived = usePerAppRows<ProjectListRow>(api.projects.listArchived, "archived-projects", repoIds);
  const statuses = new Map((statusRows ?? []).map((row) => [String(row.projectId), row]));
  const stageOf = (projectId: string): ProjectStage => statuses.get(projectId)?.stage ?? "todo";
  const users = useQuery(api.users.listAll, {});
  const [filters, setFilters] = useState<StageListFilters>(STAGE_LIST_DEFAULTS);
  const grouping = projectsGrouping.useValue("projects");
  const actions = useProjectActions({ repos, users });

  if (projects === undefined) return <ProjectPlaceholders />;
  const changeFilters = (patch: Partial<StageListFilters>) => setFilters({ ...filters, ...patch });
  const shown = searchAndSortProjects(
    projects.filter((project) => !filters.hiddenPhases.includes(stageOf(project._id))),
    filters,
  );

  if (projects.length === 0 && (archived ?? []).length === 0) {
    return (
      <EmptyState
        icon={IconLayoutKanban}
        title="No projects yet"
        description="Create a project to describe a feature and let AI help you break it down into tasks"
        action={
          <Button
            size="sm"
            fullWidth={false}
            leftIcon={<IconPlus size={16} color={EVA_THEME[scheme].primaryForeground} />}
            onPress={openNew}
          >
            Create Project
          </Button>
        }
      />
    );
  }

  const chips = projectFilterChips(filters, PROJECT_STAGES);
  return (
    <View className="flex-1">
      <ProjectsToolbar filters={filters} onChange={changeFilters} grouping={grouping} />
      <FilterChipsBar
        chips={chips}
        onClear={(key) => changeFilters(clearedProjectFilter(key))}
        onClearAll={() => changeFilters(clearedProjectFilters())}
      />
      {shown.length === 0 && chips.length > 0 ? (
        <EmptyState
          icon={IconLayoutKanban}
          title="No matching projects"
          action={
            <Button size="sm" fullWidth={false} onPress={() => changeFilters(clearedProjectFilters())}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <ProjectsAppList
          apps={apps}
          projects={shown}
          archived={archived}
          statuses={statuses}
          grouping={grouping}
          hiddenStages={filters.hiddenPhases}
          onLongPress={actions.openSheet}
        />
      )}
      {actions.dialogs}
    </View>
  );
}

function ProjectPlaceholders() {
  return <SkeletonList label="Loading projects" count={8} renderRow={(row) => <SkeletonRow index={row} />} />;
}

type Page = "root" | "sort" | "group" | "phases";

function ProjectsToolbar({
  filters,
  onChange,
  grouping,
}: {
  filters: StageListFilters;
  onChange: (patch: Partial<StageListFilters>) => void;
  grouping: ProjectListGrouping;
}) {
  const scheme = useScheme();
  const theme = EVA_THEME[scheme];
  const [page, setPage] = useState<Page | null>(null);
  const pick = (patch: Partial<StageListFilters>) => {
    onChange(patch);
    setPage(null);
  };
  const visibleCount = PROJECT_STAGES.length - filters.hiddenPhases.length;
  const phasesLabel = visibleCount === PROJECT_STAGES.length ? "All Phases" : `${visibleCount} Phases`;
  const sortLabel = `Sort: ${PROJECT_SORT_FIELD_LABELS[filters.sortField]} ${filters.sortDir === "asc" ? "↑" : "↓"}`;
  const hasActiveFilters = projectFilterChips(filters, PROJECT_STAGES).length > 0;
  const groupLabel = `Group by: ${PROJECT_LIST_GROUPING_LABELS[grouping]}`;
  const titles: Record<Page, string> = { root: "Options", sort: sortLabel, group: groupLabel, phases: phasesLabel };

  const body = (() => {
    switch (page) {
      case null:
      case "root":
        return (
          <>
            <SubmenuRow icon={IconSortDescending} title={sortLabel} onPress={() => setPage("sort")} />
            <MenuDivider />
            <SubmenuRow icon={IconLayoutList} title={groupLabel} onPress={() => setPage("group")} />
            <MenuDivider />
            <SubmenuRow icon={IconFilter} title={phasesLabel} onPress={() => setPage("phases")} />
            {hasActiveFilters ? (
              <>
                <MenuDivider />
                <SheetRow icon={IconX} title="Clear all filters" onPress={() => pick(clearedProjectFilters())} />
              </>
            ) : null}
          </>
        );
      case "sort":
        return (
          <>
            {PROJECT_SORT_FIELDS.map((field) => (
              <SheetRow
                key={field}
                title={PROJECT_SORT_FIELD_LABELS[field]}
                active={filters.sortField === field}
                onPress={() => pick({ sortField: field })}
              />
            ))}
            <MenuDivider />
            <SheetRow title="Descending ↓" active={filters.sortDir === "desc"} onPress={() => pick({ sortDir: "desc" })} />
            <SheetRow title="Ascending ↑" active={filters.sortDir === "asc"} onPress={() => pick({ sortDir: "asc" })} />
          </>
        );
      case "group":
        return PROJECT_LIST_GROUPINGS.map((option) => (
          <SheetRow
            key={option}
            title={PROJECT_LIST_GROUPING_LABELS[option]}
            active={grouping === option}
            onPress={() => {
              projectsGrouping.set("projects", option);
              setPage(null);
            }}
          />
        ));
      case "phases":
        return PROJECT_STAGES.map((stage) => {
          const { icon: Icon, text } = projectStageAppearance(stage, scheme);
          return (
            <SheetRow
              key={stage}
              leading={<Icon size={20} color={text} />}
              title={PROJECT_STAGE_LABELS[stage]}
              active={!filters.hiddenPhases.includes(stage)}
              multiple
              onPress={() => onChange({ hiddenPhases: toggleHiddenProjectPhase(filters.hiddenPhases, stage, PROJECT_STAGES) })}
            />
          );
        });
    }
  })();

  return (
    <View className="flex-row items-center gap-1.5 px-4 pb-2">
      <View className="min-w-0 flex-1">
        <SearchInput
          size="md"
          value={filters.q}
          onChange={(q) => onChange({ q })}
          label="Search projects"
          placeholder="Search projects..."
          returnKeyType="search"
        />
      </View>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="View options"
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
