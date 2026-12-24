import { api } from "@eva/backend";
import { usePerAppRows } from "@eva/shared/appFilter";
import {
  PROJECT_LIST_DEFAULTS,
  projectFilterChips,
  sameHiddenPhases,
  searchProjects,
  toggleHiddenProjectPhase,
} from "@eva/shared";
import type { ProjectStage } from "@eva/shared/projectStatus";
import type { WorkProject, WorkProjectStatus } from "@eva/shared/workRows";
import {
  DEFAULT_PROJECT_LIST_SETTINGS,
  filterProjectsOwnedBy,
  PROJECT_LIST_HIDDEN_STAGES,
  PROJECT_LIST_SORT_LABELS,
  PROJECT_LIST_SORT_ORDERS,
  PROJECT_STAGES,
  PROJECT_STAGE_LABELS,
  projectListStage,
  SHOW_ALL_PROJECTS_LABEL,
  sortProjectsForList,
  type ProjectListSettings,
} from "@eva/shared/projectView";
import { z } from "zod";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconFilter, IconLayoutKanban, IconList, IconPlus, IconUser, IconX } from "@tabler/icons-react-native";
import { Button, EmptyState, SheetRow, MenuDivider, MenuSheet, SubmenuRow } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { ProjectsBoard } from "@/projects/ProjectsBoard";
import { projectStageAppearance } from "@/projects/phaseAppearance";
import { useProjectActions } from "@/projects/useProjectActions";
import { FilterChipsBar } from "@/ui/FilterChipsBar";
import { jsonParser, persistedStore } from "@/storage/persistedStore";
import { appIds, useAppFilter, type App } from "@/ui/AppFilter";
import { HeaderSearchButton, HeaderSearchField } from "@/ui/HeaderSearch";
import { useScheme } from "@/ui/theme";
import { OptionsTrigger, WorkViewChoices, WorkViewRow } from "@/work/WorkListOptions";
import type { WorkView } from "@/work/workViews";

type StageListFilters = { q: string; hiddenPhases: ProjectStage[] };

const STAGE_LIST_DEFAULTS: StageListFilters = { q: "", hiddenPhases: [...PROJECT_LIST_HIDDEN_STAGES] };

const projectsSort = persistedStore<ProjectListSettings>(
  "projectsSort",
  DEFAULT_PROJECT_LIST_SETTINGS,
  jsonParser(
    z.object({
      projectSortOrder: z.enum(PROJECT_LIST_SORT_ORDERS).catch(DEFAULT_PROJECT_LIST_SETTINGS.projectSortOrder),
      showAll: z.boolean().catch(DEFAULT_PROJECT_LIST_SETTINGS.showAll),
    }),
  ),
);

/** The projects board of the Work tab, with its search and filters. */
export function ProjectsBoardSection({
  header,
  onViewChange,
}: {
  header: (options: ReactNode) => ReactNode;
  onViewChange: (view: WorkView) => void;
}) {
  const { repos } = useAppFilter();
  const [filters, setFilters] = useState<StageListFilters>(STAGE_LIST_DEFAULTS);
  const [searching, setSearching] = useState(false);
  const changeFilters = (patch: Partial<StageListFilters>) => setFilters({ ...filters, ...patch });
  return (
    <>
      {header(
        <>
          <HeaderSearchButton label="Search projects" onPress={() => setSearching(true)} />
          <ProjectsOptionsButton filters={filters} onChange={changeFilters} onViewChange={onViewChange} />
        </>,
      )}
      {repos === undefined ? null : repos.length === 0 ? (
        <EmptyState icon={IconLayoutKanban} title="No repos" description="Connect a repo on the web. It shows up here." />
      ) : (
        <ProjectsColumns
          apps={repos}
          filters={filters}
          onFiltersChange={changeFilters}
          searching={searching}
          onSearchingChange={setSearching}
        />
      )}
    </>
  );
}

function ProjectsColumns({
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
  const router = useRouter();
  const scheme = useScheme();
  const repoIds = appIds(apps);
  const allProjects = usePerAppRows<WorkProject>(api.projects.list, "projects", repoIds);
  const statusRows = usePerAppRows<WorkProjectStatus>(api.projects.listStatusesForRepo, "project-statuses", repoIds);
  const statuses = new Map((statusRows ?? []).map((row) => [String(row.projectId), row]));
  const users = useQuery(api.users.listAll, {});
  const sort = projectsSort.useValue("projects");
  const me = useQuery(api.auth.me, sort.showAll ? "skip" : {});
  const projects = sort.showAll ? allProjects : filterProjectsOwnedBy(allProjects, me);
  const actions = useProjectActions({ repos: apps, users });

  if (projects === undefined) return null;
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
            onPress={() => router.push("/project/new")}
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
      ) : (
        <ProjectsBoard
          apps={apps}
          projects={shown}
          statuses={statuses}
          hiddenStages={filters.hiddenPhases}
          onLongPress={actions.openSheet}
        />
      )}
      {actions.dialogs}
    </View>
  );
}

type Page = "root" | "view" | "projects" | "phases";

function ProjectsOptionsButton({
  filters,
  onChange,
  onViewChange,
}: {
  filters: StageListFilters;
  onChange: (patch: Partial<StageListFilters>) => void;
  onViewChange: (view: WorkView) => void;
}) {
  const sort = projectsSort.useValue("projects");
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
  const projectsLabel = `Sort projects: ${PROJECT_LIST_SORT_LABELS[sort.projectSortOrder]}`;
  const hasActiveFilters = !sameHiddenPhases(filters.hiddenPhases, STAGE_LIST_DEFAULTS.hiddenPhases);
  const titles: Record<Page, string> = { root: "Projects options", view: "View", projects: projectsLabel, phases: phasesLabel };

  const body = (() => {
    switch (page) {
      case null:
      case "root":
        return (
          <>
            <WorkViewRow view="projects" onPress={() => setPage("view")} />
            <MenuDivider />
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
          <WorkViewChoices
            view="projects"
            onPick={(view) => {
              setPage(null);
              onViewChange(view);
            }}
          />
        );
      case "projects":
        return PROJECT_LIST_SORT_ORDERS.map((order) => (
          <SheetRow
            key={order}
            title={PROJECT_LIST_SORT_LABELS[order]}
            active={sort.projectSortOrder === order}
            onPress={() => pickSort({ projectSortOrder: order })}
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
      <OptionsTrigger onPress={() => setPage("root")} label="Projects options" />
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
