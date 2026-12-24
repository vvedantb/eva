import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { inboxHistoryRow, inboxRows, type InboxRow } from "@eva/shared/inbox";
import { IconArrowLeft, IconHistory, IconInbox } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { PageHeader, SectionLabel } from "@vvedantb/native-ui/layout";
import {
  Button,
  closeSwipeRows,
  EmptyState,
  ListDivider,
  Pager,
  PillTabs,
} from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { SectionList, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useDismissNotification } from "@/inbox/useDismissNotification";
import { InboxRowItem, type InboxRepo } from "@/inbox/InboxRowItem";
import { TodaySection, useMarkStandupsRead } from "@/today/TodaySection";
import { AveButton } from "@/ave/AveButton";
import { SearchButton } from "@/ui/SearchButton";
import { SettingsButton } from "@/ui/SettingsButton";
import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { lastTabSection, sectionIndex } from "@/ui/sectionIndex";
import { useScheme, XS_TRACKING } from "@/ui/theme";
import { LIST_WINDOW } from "@/ui/listWindow";

type Section = "inbox" | "today";

const SECTIONS: ReadonlyArray<{ id: Section; label: string }> = [
  { id: "inbox", label: "Inbox" },
  { id: "today", label: "Today" },
];

export default function InboxScreen() {
  const router = useRouter();
  const { section: sectionParam } = useLocalSearchParams<{ section?: string }>();
  const sections = SECTIONS;
  const lastSection = lastTabSection.useValue("inbox");
  const index = sectionIndex(sections, sectionParam ?? lastSection ?? undefined);
  const showSection = (next: string | undefined) => {
    if (next) lastTabSection.set("inbox", next);
    router.setParams({ section: next });
  };
  const section = sections[index] ?? { id: "inbox", label: "Inbox" };
  useMarkStandupsRead(section.id === "today");
  const progress = useSharedValue(index);
  return (
    <TabScreen>
      <PageHeader title={section.label} action={
          <View className="flex-row items-center gap-2">
            <AveButton />
            <SearchButton />
            <SettingsButton />
          </View>
        } />
      <View className="px-4 pb-2">
        <PillTabs options={sections} value={section.id} onChange={showSection} progress={progress} />
      </View>
      <Pager
        index={index}
        count={sections.length}
        progress={progress}
        onIndexChange={(next) => showSection(sections[next]?.id)}
        renderPage={(page) => (sections[page]?.id === "today" ? <TodaySection /> : <InboxSection />)}
      />
    </TabScreen>
  );
}

function InboxSection() {
  const [history, setHistory] = useState(false);
  const waiting = useQuery(api.needsYou.list, history ? "skip" : {});
  const feed = useQuery(api.notifications.list, history ? { history: true } : "skip");
  const rows: InboxRow[] | undefined = history ? feed?.map(inboxHistoryRow) : waiting && inboxRows(waiting);
  const repos = useQuery(api.githubRepos.list, {});
  const repoById = new Map<string, InboxRepo>(
    (repos ?? []).map((repo) => [String(repo._id), { label: repo.label ?? repo.name, logoUrl: repo.logoUrl }]),
  );
  const dismiss = useDismissNotification();
  const scheme = useScheme();
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();

  const historyToggle = (
    <View
      className="items-start px-2 pt-2"
      style={{
        paddingBottom: tabBarReserve(largerText, insets.bottom),
        borderTopWidth: 1,
        borderColor: EVA_THEME[scheme].border,
      }}
    >
      <Button
        size="sm"
        variant="ghost"
        fullWidth={false}
        leftIcon={
          history ? (
            <IconArrowLeft size={14} color={EVA_THEME[scheme].mutedForeground} />
          ) : (
            <IconHistory size={14} color={EVA_THEME[scheme].mutedForeground} />
          )
        }
        onPress={() => setHistory(!history)}
      >
        {history ? "Back to Inbox" : "History"}
      </Button>
    </View>
  );

  return (
    <View className="flex-1">
      {rows === undefined ? (
        <View className="flex-1" />
      ) : rows.length === 0 ? (
        <View className="flex-1">
          <EmptyState icon={IconInbox} title={history ? "No notifications yet" : "Nothing waiting on you"} />
        </View>
      ) : (
        <SectionList
          sections={[{ label: history ? `History ${rows.length}` : undefined, data: rows }]}
          keyExtractor={(row) => row.key}
          stickySectionHeadersEnabled
          {...LIST_WINDOW}
          renderSectionHeader={({ section }) =>
            section.label === undefined ? null : (
            <View className="px-4 py-1.5" style={{ backgroundColor: EVA_THEME[scheme].background }}>
              <SectionLabel style={{ letterSpacing: XS_TRACKING, lineHeight: 24 }}>{section.label}</SectionLabel>
            </View>
          )}
          ItemSeparatorComponent={ListDivider}
          renderItem={({ item }) => (
            <InboxRowItem
              row={item}
              repo={item.repoId ? repoById.get(String(item.repoId)) : undefined}
              onDismiss={dismiss}
            />
          )}
          onScrollBeginDrag={closeSwipeRows}
        />
      )}
      {rows === undefined ? null : historyToggle}
    </View>
  );
}
