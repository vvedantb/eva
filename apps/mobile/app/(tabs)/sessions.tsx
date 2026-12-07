import { api, type Id } from "@eva/backend";
import { filterSessionsStartedBy, perRepoQueryCache, sessionListEntries } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { RailView } from "@eva/shared/railView";
import { IconPlus, IconTerminal2 } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { PageHeader } from "@vvedantb/native-ui/layout";
import {
  closeSwipeRows,
  EmptyState,
  HeaderIconButton,
  ListDivider,
  SkeletonList,
  SkeletonRow,
  type SwipeAction,
} from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useQueries, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState, type ReactNode } from "react";
import { SectionList, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QuickTasksSection, useQuickTaskRepo } from "@/quickTasks/QuickTasksSection";
import {
  SessionGroupFooter,
  SessionListRow,
  sessionActionTarget,
  useSessionGroups,
  type SessionListItem,
  type SessionRow,
} from "@/sessions/SessionGroup";
import { SessionListOptionsButton, useSessionListSettings } from "@/sessions/SessionListOptions";
import { SESSION_ACTION_ITEMS, useSessionActions } from "@/sessions/useSessionActions";
import { AppGroupHeader } from "@/ui/AppGroupHeader";
import { FoldBandHeader, FoldFooter } from "@/ui/FoldHeader";
import { SegmentedTabs } from "@/ui/SegmentedTabs";
import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { useScheme } from "@/ui/theme";
import { lastTabSection, sectionIndex } from "@/ui/sectionIndex";
import { LIST_WINDOW } from "@/ui/listWindow";

type SessionTab = "active" | "archived";
const SECTIONS: ReadonlyArray<{ id: string; view: RailView }> = [
  { id: "sessions", view: "list" },
  { id: "quick-tasks", view: "board" },
];

/**
 * The Sessions tab is the web Sessions rail: List (sessions across apps) and
 * Board (the quick tasks kanban; Reviews has its own tab). One header
 * button holds the view (List or Board) and that view's options and
 * filters, in both views. The view is `?section=`, set in place
 * (`setParams`, so it adds no history), and saved per device
 * (`lastTabSection`), so a link, a back press or a fresh launch keeps it.
 * The "+" follows the view. Search and Settings live on other tabs.
 */
export default function SessionsScreen() {
  const router = useRouter();
  const { section: sectionParam } = useLocalSearchParams<{ section?: string }>();
  const lastSection = lastTabSection.useValue("sessions");
  const view = SECTIONS[sectionIndex(SECTIONS, sectionParam ?? lastSection ?? undefined)]?.view ?? "list";
  const showView = (picked: RailView) => {
    const next = SECTIONS.find((option) => option.view === picked)?.id;
    if (!next) return;
    lastTabSection.set("sessions", next);
    router.setParams({ section: next });
  };

  return (
    <TabScreen>
      {view === "board" ? (
        <QuickTasksSection header={(options) => <SessionsHeader view="board" options={options} />} onViewChange={showView} />
      ) : (
        <>
          <SessionsHeader view="list" options={<SessionListOptionsButton onViewChange={showView} />} />
          <SessionsSection />
        </>
      )}
    </TabScreen>
  );
}

function SessionsHeader({ view, options }: { view: RailView; options: ReactNode }) {
  const router = useRouter();
  const { openNew: openNewQuickTask } = useQuickTaskRepo();
  const foreground = EVA_THEME[useScheme()].foreground;
  const isBoard = view === "board";
  return (
    <PageHeader
      title="Sessions"
      action={
        <View className="flex-row items-center gap-2">
          {options}
          <HeaderIconButton
            label={isBoard ? "New quick task" : "New session"}
            onPress={isBoard ? openNewQuickTask : () => router.push("/session/new")}
          >
            <IconPlus size={18} color={foreground} />
          </HeaderIconButton>
        </View>
      }
    />
  );
}

const SESSION_LIST_QUERIES = {
  active: api.sessions.list,
  archived: api.sessions.listArchived,
};

const sessionListQueries = perRepoQueryCache<(typeof SESSION_LIST_QUERIES)[SessionTab], Id<"githubRepos">>();

const draftMarkQueries = perRepoQueryCache<typeof api.drafts.listMarks, Id<"githubRepos">>();

function SessionsSection() {
  const router = useRouter();
  const [tab, setTab] = useState<SessionTab>("active");
  const sessionActions = useSessionActions();
  const swipeKind = tab === "archived" ? "unarchive" : "archive";
  const swipeItem = SESSION_ACTION_ITEMS[swipeKind];
  const swipe: Omit<SwipeAction, "onPress"> = {
    key: swipeKind,
    label: swipeItem.label,
    icon: swipeItem.icon,
    tone: swipeItem.warning ? "warning" : "default",
  };
  const openRowMenu = (row: SessionRow) => sessionActions.openSheet(sessionActionTarget(row));
  const runSwipe = (row: SessionRow) => sessionActions.run(swipeKind, sessionActionTarget(row));
  const repos = useQuery(api.githubRepos.list, {});
  const [settings] = useSessionListSettings();
  const me = useQuery(api.auth.me, settings.onlyMine ? {} : "skip");
  const results = useQueries(
    sessionListQueries(
      SESSION_LIST_QUERIES[tab],
      tab,
      (repos ?? []).map((repo) => repo._id),
    ),
  );
  const draftMarks = useQueries(
    draftMarkQueries(
      api.drafts.listMarks,
      "drafts",
      (repos ?? []).map((repo) => repo._id),
    ),
  );
  const draftSessionIds = new Set<string>(Object.values(draftMarks).flatMap(markedSessionIds));
  const visibleSessions = (rows: SessionListItem[] | undefined) =>
    settings.onlyMine ? filterSessionsStartedBy(rows, me ?? undefined) : rows;
  const entries =
    repos === undefined || repos.some((repo) => results[repo._id] === undefined) || (settings.onlyMine && me === undefined)
      ? undefined
      : sessionListEntries(
          repos.map((repo) => ({ repo, sessions: visibleSessions(listedSessions(results[repo._id])) })),
          settings.appSortOrder,
        );
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const grouping = tab === "active" ? settings.grouping : "app";
  const { sections, toggleOpen, toggleExpanded } = useSessionGroups(entries, { ...settings, grouping });

  return (
    <>
      <View className="px-4 pb-2">
        <SegmentedTabs
          value={tab}
          options={[
            { value: "active", label: "Active" },
            { value: "archived", label: "Archived" },
          ]}
          onChange={setTab}
        />
      </View>
      {entries === undefined ? (
        <SkeletonList
          label="Loading sessions"
          count={8}
          renderRow={(row) => <SkeletonRow index={row} leading={10} />}
        />
      ) : sections.every((section) => section.rows.length === 0) ? (
        <EmptyState
          icon={IconTerminal2}
          title={tab === "archived" ? "No archived sessions" : "No sessions yet"}
          description={tab === "archived" ? "Archive a thread from its menu." : "Press + to start one."}
        />
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(row) => row.session._id}
          stickySectionHeadersEnabled={false}
          {...LIST_WINDOW}
          renderSectionHeader={({ section }) => {
            if (section.kind === "status") {
              return (
                <View className="mt-2 px-3">
                  <FoldBandHeader
                    label={section.label}
                    count={section.rows.length}
                    noun="session"
                    open={section.open}
                    onToggle={() => toggleOpen(section.key)}
                  />
                </View>
              );
            }
            const { entry } = section;
            return (
              <AppGroupHeader
                repo={entry.repo}
                label={section.label}
                open={section.open}
                live={tab === "active" ? section.rows.filter((row) => row.session.status === "active").length : 0}
                onToggle={() => toggleOpen(section.key)}
                newLabel={`New session in ${section.label}`}
                onNew={
                  tab === "active"
                    ? () => router.push({ pathname: "/session/new", params: { repo: entry.repo._id } })
                    : undefined
                }
              />
            );
          }}
          ItemSeparatorComponent={ListDivider}
          renderItem={({ item: row }) => (
            <SessionListRow
              row={row}
              hasDraft={draftSessionIds.has(row.session._id)}
              showApp={grouping === "status"}
              onOpenMenu={openRowMenu}
              swipe={swipe}
              onSwipe={runSwipe}
            />
          )}
          renderSectionFooter={({ section }) =>
            section.kind === "status" && section.rows.length === 0 ? (
              <FoldFooter open={section.open} count={0} empty="No sessions" />
            ) : (
              <SessionGroupFooter section={section} onToggleExpanded={() => toggleExpanded(section.key)} />
            )
          }
          onScrollBeginDrag={closeSwipeRows}
          contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
        />
      )}
      {sessionActions.dialogs}
    </>
  );
}

function listedSessions(result: SessionListItem[] | Error | undefined): SessionListItem[] | undefined {
  return result === undefined || result instanceof Error ? undefined : result;
}

function markedSessionIds(result: FunctionReturnType<typeof api.drafts.listMarks> | Error | undefined): Id<"sessions">[] {
  return result === undefined || result instanceof Error ? [] : result.sessionIds;
}
