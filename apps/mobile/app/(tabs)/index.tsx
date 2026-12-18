import { inboxHooks } from "@eva/shared/inboxHooks";
import { api } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { groupInboxRows, inboxDoneTarget, inboxHistoryRow } from "@eva/shared/inbox";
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
  SkeletonList,
  SkeletonRow,
} from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation, useQuery } from "convex/react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { SectionList, View } from "react-native";
import { useSharedValue } from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { InboxRowItem, type InboxRepo, type InboxRow } from "@/inbox/InboxRowItem";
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

/**
 * The Inbox tab: the Inbox and Today (always there, as the web rail's Today;
 * its off state turns the Daily standup on), switched by pills under the
 * title (`?section=`) or a sideways swipe (`Pager`), as the other tabs. The
 * header has global search and the gear, the one way to Settings.
 * The Inbox page is the web Inbox at phone width: one list grouped by urgency
 * (`@eva/shared/inbox`), a tap opens the chat, a swipe left is Done with Undo.
 */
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

const useInboxRows = inboxHooks(useQuery);

function InboxSection() {
  const [history, setHistory] = useState(false);
  const inboxRows = useInboxRows(history ? "skip" : {});
  const feed = useQuery(api.notifications.list, history ? { history: true } : "skip");
  const rows: InboxRow[] | undefined = history ? feed?.map(inboxHistoryRow) : inboxRows;
  const repos = useQuery(api.githubRepos.list, {});
  const repoById = new Map<string, InboxRepo>(
    (repos ?? []).map((repo) => [String(repo._id), { label: repo.label ?? repo.name, logoUrl: repo.logoUrl }]),
  );
  const markDone = useMutation(api.inbox.markDone);
  const undoDone = useMutation(api.inbox.undoDone);
  const archiveMany = useMutation(api.notifications.archiveMany);
  const unarchiveMany = useMutation(api.notifications.unarchiveMany);
  const scheme = useScheme();
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();

  const done = async (row: InboxRow): Promise<void> => {
    const target = inboxDoneTarget(row);
    if (!target) return;
    if (target.kind === "chat") {
      const { chatId, notificationId } = target;
      const marked = markDone({ chatId, notificationId });
      marked.catch(() => toast.error("Couldn't mark as done", { id: "inbox-done" }));
      toast.success("Done", {
        action: {
          label: "Undo",
          onPress: () => void marked.then((undo) => undoDone({ chatId, ...undo })),
        },
      });
      await marked;
      return;
    }
    const ids = [target.notificationId];
    const archived = archiveMany({ ids });
    archived.catch(() => toast.error("Couldn't mark as done", { id: "inbox-done" }));
    toast.success("Done", { action: { label: "Undo", onPress: () => void unarchiveMany({ ids }) } });
    await archived;
  };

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
        <SkeletonList
          label="Loading inbox"
          count={8}
          renderRow={(row) => <SkeletonRow index={row} lines={2} minHeight={72} />}
        />
      ) : rows.length === 0 ? (
        <View className="flex-1">
          <EmptyState icon={IconInbox} title={history ? "No notifications yet" : "Nothing new since you looked"} />
        </View>
      ) : (
        <SectionList
          sections={
            history
              ? [{ label: `History ${rows.length}`, data: rows }]
              : groupInboxRows(rows).map((section) => ({
                  label: `${section.label} ${section.rows.length}`,
                  data: section.rows,
                }))
          }
          keyExtractor={(row) => row.key}
          stickySectionHeadersEnabled
          {...LIST_WINDOW}
          renderSectionHeader={({ section }) => (
            <View className="px-4 py-1.5" style={{ backgroundColor: EVA_THEME[scheme].background }}>
              <SectionLabel style={{ letterSpacing: XS_TRACKING, lineHeight: 24 }}>{section.label}</SectionLabel>
            </View>
          )}
          ItemSeparatorComponent={ListDivider}
          renderItem={({ item }) => (
            <InboxRowItem
              row={item}
              repo={item.repoId ? repoById.get(String(item.repoId)) : undefined}
              onDone={done}
            />
          )}
          onScrollBeginDrag={closeSwipeRows}
        />
      )}
      {rows === undefined ? null : historyToggle}
    </View>
  );
}
