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
import { ActivityIndicator, Pressable, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { QuickTasksSection, useQuickTaskRepo } from "@/quickTasks/QuickTasksSection";
import {
  SessionGroupFooter,
  SessionListRow,
  sessionActionTarget,
  useSessionGroups,
  type SessionGroupSection,
  type SessionListItem,
  type SessionRow,
} from "@/sessions/SessionGroup";
import { useFinishedSessions, type FinishedSessionRow } from "@eva/shared/finishedSessions";
import type { PagedColumn } from "@eva/shared/pagedColumns";
import { SessionListOptionsButton, useSessionListSettings } from "@/sessions/SessionListOptions";
import { SESSION_ACTION_ITEMS, useSessionActions } from "@/sessions/useSessionActions";
import { AppGroupHeader } from "@/ui/AppGroupHeader";
import { FoldBandHeader, FoldFooter } from "@/ui/FoldHeader";
import { TabScreen } from "@vvedantb/native-ui/expo-router";
import { useScheme } from "@/ui/theme";
import { lastTabSection, sectionIndex } from "@/ui/sectionIndex";
import { LIST_WINDOW } from "@/ui/listWindow";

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

const sessionListQueries = perRepoQueryCache<typeof api.sessions.list, Id<"githubRepos">>();
const FINISHED_KEY = "finished";

const draftMarkQueries = perRepoQueryCache<typeof api.drafts.listMarks, Id<"githubRepos">>();

function SessionsSection() {
  const router = useRouter();
  const [finishedOpen, setFinishedOpen] = useState(false);
  const sessionActions = useSessionActions();
  const swipeKindOf = (row: SessionRow) => (row.session.archived ? "unarchive" : "archive");
  const swipeOf = (row: SessionRow): Omit<SwipeAction, "onPress"> => {
    const kind = swipeKindOf(row);
    const item = SESSION_ACTION_ITEMS[kind];
    return { key: kind, label: item.label, icon: item.icon, tone: item.warning ? "warning" : "default" };
  };
  const openRowMenu = (row: SessionRow) => sessionActions.openSheet(sessionActionTarget(row));
  const runSwipe = (row: SessionRow) => sessionActions.run(swipeKindOf(row), sessionActionTarget(row));
  const repos = useQuery(api.githubRepos.list, {});
  const [settings] = useSessionListSettings();
  const me = useQuery(api.auth.me, settings.showAll ? "skip" : {});
  const results = useQueries(
    sessionListQueries(
      api.sessions.list,
      "active",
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
    settings.showAll ? rows : filterSessionsStartedBy(rows, me ?? undefined);
  const entries =
    repos === undefined || repos.some((repo) => results[repo._id] === undefined) || (!settings.showAll && me === undefined)
      ? undefined
      : sessionListEntries(
          repos.map((repo) => ({ repo, sessions: visibleSessions(listedSessions(results[repo._id])) })),
          settings.appSortOrder,
        );
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const grouping = settings.grouping;
  const { sections: groupSections, toggleOpen, toggleExpanded } = useSessionGroups(entries, settings);
  const finished = useFinishedSessions(finishedOpen ? !settings.showAll : null);
  const repoOf = new Map((repos ?? []).map((repo) => [repo._id, repo]));
  const liveFinishedRows = groupSections.flatMap((section) =>
    section.kind === "status" && section.status === "finished" ? section.rows : [],
  );
  const finishedRows: SessionRow[] = [
    ...liveFinishedRows,
    ...finished.rows.flatMap((session) => {
      const repo = repoOf.get(session.repoId);
      return repo ? [{ session, repo }] : [];
    }),
  ];
  const finishedSection: SessionGroupSection = {
    key: FINISHED_KEY,
    label: "Finished",
    kind: "status",
    status: "finished",
    rows: finishedRows,
    data: finishedOpen ? finishedRows : [],
    open: finishedOpen,
    expanded: true,
  };
  const sections = [
    ...groupSections.filter((section) => !(section.kind === "status" && section.status === "finished")),
    finishedSection,
  ];

  return (
    <>
      {entries === undefined ? (
        <SkeletonList
          label="Loading sessions"
          count={8}
          renderRow={(row) => <SkeletonRow index={row} leading={10} />}
        />
      ) : groupSections.every((section) => section.rows.length === 0) && !finishedOpen ? (
        <>
          <EmptyState icon={IconTerminal2} title="No sessions yet" description="Press + to start one." />
          <View className="px-3">
            <FoldBandHeader label="Finished" noun="session" open={false} onToggle={() => setFinishedOpen(true)} />
          </View>
        </>
      ) : (
        <SectionList
          sections={sections}
          keyExtractor={(row) => row.session._id}
          stickySectionHeadersEnabled={false}
          {...LIST_WINDOW}
          renderSectionHeader={({ section }) => {
            if (section.key === FINISHED_KEY) {
              return (
                <View className="mt-2 px-3">
                  <FoldBandHeader
                    label={section.label}
                    noun="session"
                    open={section.open}
                    onToggle={() => setFinishedOpen((open) => !open)}
                  />
                </View>
              );
            }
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
                live={section.rows.filter((row) => row.session.status === "active").length}
                onToggle={() => toggleOpen(section.key)}
                newLabel={`New session in ${section.label}`}
                onNew={() => router.push({ pathname: "/session/new", params: { repo: entry.repo._id } })}
              />
            );
          }}
          ItemSeparatorComponent={ListDivider}
          renderItem={({ item: row }) => (
            <SessionListRow
              row={row}
              hasDraft={draftSessionIds.has(row.session._id)}
              showApp={grouping === "status" || row.session.archived}
              onOpenMenu={openRowMenu}
              swipe={swipeOf(row)}
              onSwipe={runSwipe}
            />
          )}
          renderSectionFooter={({ section }) =>
            section.key === FINISHED_KEY ? (
              <FinishedFooter open={section.open} count={section.rows.length} finished={finished} />
            ) : section.kind === "status" && section.rows.length === 0 ? (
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

function FinishedFooter({ open, count, finished }: { open: boolean; count: number; finished: PagedColumn<FinishedSessionRow> }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  if (!open) return <FoldFooter open={false} count={count} empty="" />;
  if (finished.status === "loading" || finished.status === "loadingMore") {
    return (
      <View className="items-center py-3">
        <ActivityIndicator color={muted} />
      </View>
    );
  }
  if (finished.status === "canLoadMore") {
    return (
      <Pressable accessibilityRole="button" onPress={finished.loadMore} className="min-h-11 flex-row items-center px-4 active:opacity-70">
        <Text className="font-instrument-sans-medium text-sm" style={{ color: muted, fontWeight: "500" }}>
          Show more
        </Text>
      </Pressable>
    );
  }
  return <FoldFooter open count={count} empty="No finished sessions" />;
}
