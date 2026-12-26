import { api } from "@eva/backend";
import { repoDisplayLabel } from "@eva/shared";
import { inboxRows, type InboxRow } from "@eva/shared/inbox";
import { IconInbox } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { PageHeader } from "@vvedantb/native-ui/layout";
import {
  closeSwipeRows,
  EmptyState,
  ListDivider,
  Pager,
  PillTabs,
} from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { FlatList, View } from "react-native";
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
  const waiting = useQuery(api.needsYou.list, {});
  const rows: InboxRow[] | undefined = waiting && inboxRows(waiting);
  const repos = useQuery(api.githubRepos.list, {});
  const repoById = new Map<string, InboxRepo>(
    (repos ?? []).map((repo) => [String(repo._id), { label: repoDisplayLabel(repo), logoUrl: repo.logoUrl }]),
  );
  const dismiss = useDismissNotification();
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();

  return (
    <View className="flex-1">
      {rows === undefined ? (
        <View className="flex-1" />
      ) : rows.length === 0 ? (
        <View className="flex-1">
          <EmptyState icon={IconInbox} title="Nothing waiting on you" />
        </View>
      ) : (
        <FlatList
          data={rows}
          keyExtractor={(row) => row.key}
          contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
          {...LIST_WINDOW}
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
    </View>
  );
}
