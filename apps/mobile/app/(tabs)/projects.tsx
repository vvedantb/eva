import { api } from "@eva/backend";
import { useQuery } from "convex/react";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconPlus } from "@tabler/icons-react-native";
import { PageHeader } from "@vvedantb/native-ui/layout";
import { HeaderIconButton, Pager, PillTabs } from "@vvedantb/native-ui/primitives";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { DocsSection } from "@/docs/DocsSection";
import { AutomationsSection } from "@/automations/AutomationsSection";
import {
  ProjectsOptionsButton,
  ProjectsSection,
  STAGE_LIST_DEFAULTS,
  useProjectRepo,
  type StageListFilters,
} from "@/projects/ProjectsSection";
import { HeaderSearchButton } from "@/ui/HeaderSearch";
import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { useScheme } from "@/ui/theme";
import { lastTabSection, sectionIndex } from "@/ui/sectionIndex";
import { useNewAutomation } from "@/automations/useNewAutomation";
import { useRepoParam } from "@/ui/RepoPicker";
import { StatsSection } from "@/stats/StatsSection";

type Section = "projects" | "docs" | "automations" | "stats";

const SECTIONS: ReadonlyArray<{ id: Section; label: string }> = [
  { id: "projects", label: "Projects" },
  { id: "docs", label: "Documents" },
  { id: "automations", label: "Automations" },
  { id: "stats", label: "Stats" },
];

/**
 * The Projects tab holds the web's per-repo pages that are not a place to
 * chat: Projects (`ProjectsClient`), Documents (the drawer's Documents
 * panel), Automations (the web Automations sidebar) and Stats (the web Stats page, its own app filter), switched by pills under the title (`?section=`)
 * or a sideways swipe on the content (`Pager`), as the Sessions tab. All
 * of them share the repo (`?repo=`). Today moved to the Inbox tab. The
 * title follows the section; Projects, Documents and Automations have a "+"
 * (the web "New Project", "New document" and the Automations Hub's "New").
 */
export default function ProjectsScreen() {
  const router = useRouter();
  const { section: sectionParam } = useLocalSearchParams<{ section?: string }>();
  const { openNew } = useProjectRepo();
  const { repo } = useRepoParam();
  const [filters, setFilters] = useState<StageListFilters>(STAGE_LIST_DEFAULTS);
  const [searching, setSearching] = useState(false);
  const changeFilters = (patch: Partial<StageListFilters>) => setFilters({ ...filters, ...patch });
  const newAutomation = useNewAutomation(repo?._id);
  const sections = SECTIONS;
  const lastSection = lastTabSection.useValue("projects");
  const index = sectionIndex(sections, sectionParam ?? lastSection ?? undefined);
  const showSection = (next: string | undefined) => {
    if (next) lastTabSection.set("projects", next);
    router.setParams({ section: next });
  };
  const section = sections[index] ?? { id: "projects", label: "Projects" };
  const progress = useSharedValue(index);
  const foreground = EVA_THEME[useScheme()].foreground;
  const unreadAutomations = useQuery(api.automations.countUnreadAll, {}) ?? 0;
  const pills = sections.map((option) =>
    option.id === "automations" && unreadAutomations > 0 ? { ...option, label: `${option.label} ${unreadAutomations}` } : option,
  );
  return (
    <TabScreen>
      <PageHeader
        title={section.label}
        action={
          <View className="flex-row items-center gap-2">
            {section.id === "projects" ? (
              <>
                <HeaderSearchButton label="Search projects" onPress={() => setSearching(true)} />
                <ProjectsOptionsButton filters={filters} onChange={changeFilters} />
                <HeaderIconButton label="New project" onPress={openNew}>
                  <IconPlus size={18} color={foreground} />
                </HeaderIconButton>
              </>
            ) : section.id === "docs" ? (
              <HeaderIconButton
                label="New document"
                onPress={() => router.push(repo ? { pathname: "/doc/new", params: { repo: repo._id } } : "/doc/new")}
              >
                <IconPlus size={18} color={foreground} />
              </HeaderIconButton>
            ) : section.id === "automations" ? (
              <HeaderIconButton label="New automation" onPress={newAutomation.open}>
                <IconPlus size={18} color={foreground} />
              </HeaderIconButton>
            ) : null}
          </View>
        }
      />
      <View className="px-4 pb-2">
        <PillTabs
          options={pills}
          value={section.id}
          onChange={showSection}
          progress={progress}
        />
      </View>
      <Pager
        index={index}
        count={sections.length}
        progress={progress}
        onIndexChange={(next) => showSection(sections[next]?.id)}
        renderPage={(page) => {
          switch (sections[page]?.id) {
            case "docs":
              return <DocsSection />;
            case "automations":
              return <AutomationsSection />;
            case "stats":
              return <StatsSection />;
            default:
              return (
                <ProjectsSection
                  filters={filters}
                  onFiltersChange={changeFilters}
                  searching={searching}
                  onSearchingChange={setSearching}
                />
              );
          }
        }}
      />
      {newAutomation.dialog}
    </TabScreen>
  );
}
