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
import { RAIL_SECTION_VIEWS, type RailView } from "@eva/shared/railView";
import {
  DEFAULT_PROJECT_LIST_SETTINGS,
  filterProjectsOwnedBy,
  PROJECT_APP_SORT_LABELS,
  DEFAULT_PROJECT_LIST_GROUPING,
  PROJECT_LIST_GROUPINGS,
  PROJECT_LIST_GROUPING_LABELS,
  PROJECT_LIST_HIDDEN_STAGES,
  PROJECT_LIST_SORT_LABELS,
  PROJECT_LIST_SORT_ORDERS,
  PROJECT_STAGES,
  PROJECT_STAGE_LABELS,
  projectListStage,
  SHOW_ALL_PROJECTS_LABEL,
  sortProjectAppsForList,
  sortProjectsForList,
  type ProjectListGrouping,
  type ProjectListSettings,
} from "@eva/shared/projectView";
import { z } from "zod";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconCategory, IconFilter, IconLayoutKanban, IconList, IconPlus, IconSortDescending, IconUser, IconX } from "@tabler/icons-react-native";
import { Button, EmptyState, SheetRow, SkeletonList, SkeletonRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { ProjectsBoard } from "@/projects/ProjectsBoard";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import { useProjectActions } from "@/projects/useProjectActions";
import { FilterChipsBar } from "@/ui/FilterChipsBar";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { ProjectsAppList, type ProjectListRow, type ProjectStatusRow } from "@/projects/ProjectsAppList";
import { appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { HeaderSearchField } from "@/ui/HeaderSearch";
import { SessionsOptionsTrigger, SessionViewChoices, SessionViewRow } from "@/sessions/SessionListOptions";
import { useScheme } from "@/ui/theme";

export type StageListFilters = { q: string; hiddenPhases: ProjectStage[] };

export const STAGE_LIST_DEFAULTS: StageListFilters = { q: "", hiddenPhases: [...PROJECT_LIST_HIDDEN_STAGES] };

const projectsGrouping = persistedStore<ProjectListGrouping>(
  "projectsGroupByV2",
  DEFAULT_PROJECT_LIST_GROUPING,
  jsonParser(z.enum(PROJECT_LIST_GROUPINGS)),
);

const PROJECT_VIEWS: readonly RailView[] = RAIL_SECTION_VIEWS.projects.filter((view) => view !== "timeline");

export const projectsView = persistedStore<RailView>("projectsView", "list", jsonParser(z.enum(["list", "board"])));

const projectsSort = persistedStore<ProjectListSettings>(
  "projectsSort",
  DEFAULT_PROJECT_LIST_SETTINGS,
  jsonParser(
    z.object({
      appSortOrder: z.enum(APP_SORT_ORDERS).catch(DEFAULT_PROJECT_LIST_SETTINGS.appSortOrder),
      projectSortOrder: z.enum(PROJECT_LIST_SORT_ORDERS).catch(DEFAULT_PROJECT_LIST_SETTINGS.projectSortOrder),
      showAll: z.boolean().catch(DEFAULT_PROJECT_LIST_SETTINGS.showAll),
    }),
  ),
);

/** The new-project screen, which picks its own app, as the web "New Project". */
export function useProjectRepo() {
  const router = useRouter();
  return { openNew: () => router.push("/project/new") };
}

/**
 * The phone Projects section, as the web Projects sidebar, over every app (no
 * app filter). The header holds the search button and the Options button
 * (`ProjectsOptionsButton`: Group by, Sort apps, Sort projects, Show all
 * projects, stages; only the person's own projects by default); the
 * filters and the search state live in the screen. Below: the search field
 * when open, "Filtered by" chips, then the compact project list grouped by app or stage (`ProjectsAppList`). A long
 * press on a row opens the project menu (`useProjectActions`).
 */
export function ProjectsSection({
  filters,
  onFiltersChange,
  searching,
  onSearchingChange,
}: {
  filters: StageListFilters;
  onFiltersChange: (patch: Partial<StageListFilters>) => void;
  searching: boolean;
  onSearchingChange: (searching: boolean) => void;
}) {
  const { repos } = useAppFilter();
  if (repos === undefined) return <ProjectPlaceholders />;
  if (repos.length === 0) {
    return <EmptyState icon={IconLayoutKanban} title="No repos" description="Connect a repo on the web. It shows up here." />;
  }
  return (
    <ProjectsList
      apps={repos}
      filters={filters}
      onFiltersChange={onFiltersChange}
      searching={searching}
      onSearchingChange={onSearchingChange}
    />
  );
}

function ProjectsList({
  apps,
  filters,
  onFiltersChange: changeFilters,
  searching,
  onSearchingChange,
}: {
  apps: App[];
  filters: StageListFilters;
  onFiltersChange: (patch: Partial<StageListFilters>) => void;
  searching: boolean;
  onSearchingChange: (searching: boolean) => void;
}) {
  const { openNew } = useProjectRepo();
  const scheme = useScheme();
  const repoIds = appIds(apps);
  const allProjects = usePerAppRows<ProjectListRow>(api.projects.list, "projects", repoIds);
  const statusRows = usePerAppRows<ProjectStatusRow>(api.projects.listStatusesForRepo, "project-statuses", repoIds);
  const statuses = new Map((statusRows ?? []).map((row) => [String(row.projectId), row]));
  const users = useQuery(api.users.listAll, {});
  const grouping = projectsGrouping.useValue("projects");
  const sort = projectsSort.useValue("projects");
  const me = useQuery(api.auth.me, sort.showAll ? "skip" : {});
  const projects = sort.showAll ? allProjects : filterProjectsOwnedBy(allProjects, me);
  const view = projectsView.useValue("projects");
  const actions = useProjectActions({ repos: apps, users });

  if (projects === undefined) return <ProjectPlaceholders />;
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
      <HeaderSearchField
        value={filters.q}
        onChange={(q) => changeFilters({ q })}
        searching={searching}
        onSearchingChange={onSearchingChange}
        label="Search projects"
      />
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
      ) : view === "board" ? (
        <ProjectsBoard
          apps={apps}
          projects={shown}
          statuses={statuses}
          hiddenStages={filters.hiddenPhases}
          onLongPress={actions.openSheet}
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

type Page = "root" | "view" | "apps" | "projects" | "group" | "phases";

export function ProjectsOptionsButton({
  filters,
  onChange,
}: {
  filters: StageListFilters;
  onChange: (patch: Partial<StageListFilters>) => void;
}) {
  const grouping = projectsGrouping.useValue("projects");
  const sort = projectsSort.useValue("projects");
  const view = projectsView.useValue("projects");
  const scheme = useScheme();
  const [page, setPage] = useState<Page | null>(null);
  const pick = (patch: Partial<StageListFilters>) => {
    onChange(patch);
    setPage(null);
  };
  const visibleCount = PROJECT_STAGES.length - filters.hiddenPhases.length;
  const phasesLabel = visibleCount === PROJECT_STAGES.length ? "All Phases" : `${visibleCount} Phases`;
  const pickSort = (patch: Partial<ProjectListSettings>) => {
    projectsSort.set("projects", { ...sort, ...patch });
    setPage(null);
  };
  const appsLabel = `Sort apps: ${PROJECT_APP_SORT_LABELS[sort.appSortOrder]}`;
  const projectsLabel = `Sort projects: ${PROJECT_LIST_SORT_LABELS[sort.projectSortOrder]}`;
  const hasActiveFilters = !sameHiddenPhases(filters.hiddenPhases, STAGE_LIST_DEFAULTS.hiddenPhases);
  const groupLabel = `Group by: ${PROJECT_LIST_GROUPING_LABELS[grouping]}`;
  const titles: Record<Page, string> = { root: "Options", view: "View", apps: appsLabel, projects: projectsLabel, group: groupLabel, phases: phasesLabel };

  const body = (() => {
    switch (page) {
      case null:
      case "root":
        return (
          <>
            <SessionViewRow view={view} onPress={() => setPage("view")} />
            <MenuDivider />
            {view === "list" ? (
              <>
                <SubmenuRow icon={IconCategory} title={groupLabel} onPress={() => setPage("group")} />
                <MenuDivider />
              </>
            ) : null}
            {view === "list" && grouping === "app" ? <SubmenuRow icon={IconSortDescending} title={appsLabel} onPress={() => setPage("apps")} /> : null}
            <SubmenuRow icon={IconList} title={projectsLabel} onPress={() => setPage("projects")} />
            <SheetRow
              icon={IconUser}
              title={SHOW_ALL_PROJECTS_LABEL}
              multiple
              active={sort.showAll}
              onPress={() => projectsSort.set("projects", { ...sort, showAll: !sort.showAll })}
            />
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
      case "view":
        return (
          <SessionViewChoices
            view={view}
            views={PROJECT_VIEWS}
            onPick={(picked) => {
              projectsView.set("projects", picked);
              setPage(null);
            }}
          />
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
    <>
      <SessionsOptionsTrigger onPress={() => setPage("root")} label="Projects options" />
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
