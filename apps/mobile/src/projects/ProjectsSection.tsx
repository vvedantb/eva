import { api } from "@eva/backend";
import { usePerAppRows } from "@eva/shared/appFilter";
import {
  APP_SORT_ORDERS,
  PROJECT_LIST_DEFAULTS,
  projectFilterChips,
  sameHiddenPhases,
  searchProjects,
  toggleHiddenProjectPhase,
} from "@eva/shared";
import type { ProjectStage } from "@eva/shared/projectStatus";
import {
  DEFAULT_PROJECT_LIST_SORT,
  PROJECT_APP_SORT_LABELS,
  PROJECT_LIST_GROUPINGS,
  PROJECT_LIST_GROUPING_LABELS,
  PROJECT_LIST_HIDDEN_STAGES,
  PROJECT_LIST_SORT_LABELS,
  PROJECT_LIST_SORT_ORDERS,
  PROJECT_STAGES,
  PROJECT_STAGE_LABELS,
  projectListStage,
  sortProjectAppsForList,
  sortProjectsForList,
  type ProjectListGrouping,
  type ProjectListSort,
} from "@eva/shared/projectView";
import { z } from "zod";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCategory, IconFilter, IconLayoutKanban, IconList, IconPlus, IconSettings, IconSortDescending, IconX } from "@tabler/icons-react-native";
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

type StageListFilters = { q: string; hiddenPhases: ProjectStage[] };

/** Done starts hidden (`PROJECT_LIST_HIDDEN_STAGES`); the Phases filter shows it again. */
const STAGE_LIST_DEFAULTS: StageListFilters = { q: "", hiddenPhases: [...PROJECT_LIST_HIDDEN_STAGES] };

const projectsGrouping = persistedStore<ProjectListGrouping>("projectsGroupBy", "app", jsonParser(z.enum(PROJECT_LIST_GROUPINGS)));

const projectsSort = persistedStore<ProjectListSort>(
  "projectsSort",
  DEFAULT_PROJECT_LIST_SORT,
  jsonParser(
    z.object({
      appSortOrder: z.enum(APP_SORT_ORDERS).catch(DEFAULT_PROJECT_LIST_SORT.appSortOrder),
      projectSortOrder: z.enum(PROJECT_LIST_SORT_ORDERS).catch(DEFAULT_PROJECT_LIST_SORT.projectSortOrder),
    }),
  ),
);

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
 * Options sheet (Group by, Sort apps, Sort projects, stages) with "Filtered by" chips, then the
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
  const statuses = new Map((statusRows ?? []).map((row) => [String(row.projectId), row]));
  const users = useQuery(api.users.listAll, {});
  const [filters, setFilters] = useState<StageListFilters>(STAGE_LIST_DEFAULTS);
  const grouping = projectsGrouping.useValue("projects");
  const sort = projectsSort.useValue("projects");
  const actions = useProjectActions({ repos, users });

  if (projects === undefined) return <ProjectPlaceholders />;
  const changeFilters = (patch: Partial<StageListFilters>) => setFilters({ ...filters, ...patch });
  const shown = sortProjectsForList(
    searchProjects(
      projects.filter((project) => !filters.hiddenPhases.includes(projectListStage(project, statuses.get(project._id)))),
      filters.q,
    ),
    sort.projectSortOrder,
  );

  if (projects.length === 0) {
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

  const chips = projectFilterChips({ ...PROJECT_LIST_DEFAULTS, ...filters }, PROJECT_STAGES, STAGE_LIST_DEFAULTS.hiddenPhases);
  return (
    <View className="flex-1">
      <ProjectsToolbar filters={filters} onChange={changeFilters} grouping={grouping} sort={sort} />
      <FilterChipsBar
        chips={chips}
        onClear={() => changeFilters({ hiddenPhases: STAGE_LIST_DEFAULTS.hiddenPhases })}
        onClearAll={() => changeFilters({ hiddenPhases: STAGE_LIST_DEFAULTS.hiddenPhases })}
      />
      {shown.length === 0 && filters.hiddenPhases.length > 0 ? (
        <EmptyState
          icon={IconLayoutKanban}
          title="No matching projects"
          action={
            <Button size="sm" fullWidth={false} onPress={() => changeFilters({ hiddenPhases: [] })}>
              Clear filters
            </Button>
          }
        />
      ) : (
        <ProjectsAppList
          apps={sortProjectAppsForList(apps, projects, sort.appSortOrder)}
          projects={shown}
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

type Page = "root" | "apps" | "projects" | "group" | "phases";

function ProjectsToolbar({
  filters,
  onChange,
  grouping,
  sort,
}: {
  filters: StageListFilters;
  onChange: (patch: Partial<StageListFilters>) => void;
  grouping: ProjectListGrouping;
  sort: ProjectListSort;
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
  const pickSort = (patch: Partial<ProjectListSort>) => {
    projectsSort.set("projects", { ...sort, ...patch });
    setPage(null);
  };
  const appsLabel = `Sort apps: ${PROJECT_APP_SORT_LABELS[sort.appSortOrder]}`;
  const projectsLabel = `Sort projects: ${PROJECT_LIST_SORT_LABELS[sort.projectSortOrder]}`;
  const hasActiveFilters = !sameHiddenPhases(filters.hiddenPhases, STAGE_LIST_DEFAULTS.hiddenPhases);
  const groupLabel = `Group by: ${PROJECT_LIST_GROUPING_LABELS[grouping]}`;
  const titles: Record<Page, string> = { root: "Options", apps: appsLabel, projects: projectsLabel, group: groupLabel, phases: phasesLabel };

  const body = (() => {
    switch (page) {
      case null:
      case "root":
        return (
          <>
            <SubmenuRow icon={IconCategory} title={groupLabel} onPress={() => setPage("group")} />
            <MenuDivider />
            {grouping === "app" ? <SubmenuRow icon={IconSortDescending} title={appsLabel} onPress={() => setPage("apps")} /> : null}
            <SubmenuRow icon={IconList} title={projectsLabel} onPress={() => setPage("projects")} />
            <MenuDivider />
            <SubmenuRow icon={IconFilter} title={phasesLabel} onPress={() => setPage("phases")} />
            {hasActiveFilters ? (
              <>
                <MenuDivider />
                <SheetRow icon={IconX} title="Clear all filters" onPress={() => pick({ hiddenPhases: STAGE_LIST_DEFAULTS.hiddenPhases })} />
              </>
            ) : null}
          </>
        );
      case "apps":
        return APP_SORT_ORDERS.map((order) => (
          <SheetRow
            key={order}
            title={PROJECT_APP_SORT_LABELS[order]}
            active={sort.appSortOrder === order}
            onPress={() => pickSort({ appSortOrder: order })}
          />
        ));
      case "projects":
        return PROJECT_LIST_SORT_ORDERS.map((order) => (
          <SheetRow
            key={order}
            title={PROJECT_LIST_SORT_LABELS[order]}
            active={sort.projectSortOrder === order}
            onPress={() => pickSort({ projectSortOrder: order })}
          />
        ));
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
