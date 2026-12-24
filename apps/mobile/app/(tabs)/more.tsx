import { api } from "@eva/backend";
import { useQuery } from "convex/react";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconPlus } from "@tabler/icons-react-native";
import { PageHeader } from "@vvedantb/native-ui/layout";
import { HeaderIconButton, Pager, PillTabs } from "@vvedantb/native-ui/primitives";
import { useLocalSearchParams, useRouter } from "expo-router";
import { View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { DocsOptionsButton, DocsSection } from "@/docs/DocsSection";
import { AutomationsSection } from "@/automations/AutomationsSection";
import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { useScheme } from "@/ui/theme";
import { lastTabSection, sectionIndex } from "@/ui/sectionIndex";
import { useNewAutomation } from "@/automations/useNewAutomation";
import { StatsSection } from "@/stats/StatsSection";

type Section = "docs" | "automations" | "stats";

const SECTIONS: ReadonlyArray<{ id: Section; label: string }> = [
  { id: "docs", label: "Documents" },
  { id: "automations", label: "Automations" },
  { id: "stats", label: "Stats" },
];

export default function MoreScreen() {
  const router = useRouter();
  const { section: sectionParam } = useLocalSearchParams<{ section?: string }>();
  const newAutomation = useNewAutomation();
  const sections = SECTIONS;
  const lastSection = lastTabSection.useValue("more");
  const index = sectionIndex(sections, sectionParam ?? lastSection ?? undefined);
  const showSection = (next: string | undefined) => {
    if (next) lastTabSection.set("more", next);
    router.setParams({ section: next });
  };
  const section = sections[index] ?? { id: "docs", label: "Documents" };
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
            {section.id === "docs" ? (
              <>
                <DocsOptionsButton />
                <HeaderIconButton
                label="New document"
                  onPress={() => router.push("/doc/new")}
                >
                  <IconPlus size={18} color={foreground} />
                </HeaderIconButton>
              </>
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
            case "automations":
              return <AutomationsSection />;
            case "stats":
              return <StatsSection />;
            default:
              return <DocsSection />;
          }
        }}
      />
      {newAutomation.dialog}
    </TabScreen>
  );
}
