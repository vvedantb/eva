import { api, type Id } from "@eva/backend";
import { liveUnread, perRepoQueryCache, repoDisplayLabel, WORK_SECTION_LABELS, workAppGroups, workItemSandbox, workSections, type WorkSection } from "@eva/shared";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useWorkRows, type WorkApp, type WorkRow, type WorkSessionRow } from "@eva/shared/workRows";
import { IconDots, IconLayoutKanban, IconTerminal2 } from "@tabler/icons-react-native";
import { tabBarReserve } from "@vvedantb/native-ui/floating";
import { closeSwipeRows, EmptyState, ListDivider } from "@vvedantb/native-ui/primitives";
import { useLargerText } from "@vvedantb/native-ui/theme";
import { useQueries, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, SectionList, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ProjectListRow } from "@/projects/ProjectListRow";
import { useProjectActions } from "@/projects/useProjectActions";
import { SessionListRow, sessionActionTarget } from "@/sessions/SessionListRow";
import { SESSION_ACTION_ITEMS, useSessionActions } from "@/sessions/useSessionActions";
import { persistedIdSet } from "@/storage/persistedStore";
import { AppGroupHeader } from "@/ui/AppGroupHeader";
import { LIST_WINDOW } from "@/ui/listWindow";
import { useScheme } from "@/ui/theme";
import { useWorkListSettings } from "@/work/WorkListOptions";
import type { WorkView } from "@/work/workViews";

const closedAppGroups = persistedIdSet("sessionGroupsClosed");

const draftMarkQueries = perRepoQueryCache<typeof api.drafts.listMarks, Id<"githubRepos">>();

type ListSection =
  | { kind: "status"; key: WorkSection; data: WorkRow[] }
  | { kind: "app"; key: string; repo: WorkApp; rows: WorkRow[]; data: WorkRow[]; open: boolean; expanded: boolean };

/**
 * Every app's open projects and standalone sessions in one list, as the web
 * `WorkSidebar`: status sections, or one foldable group per app. Apps start
 * open, and an app with no work is left out.
 */
export function WorkList({ onViewChange }: { onViewChange: (view: WorkView) => void }) {
  const repos = useQuery(api.githubRepos.list, {});
  const users = useQuery(api.users.listAll, {});
  const [settings] = useWorkListSettings();
  const rows = useWorkRows(repos, settings.showAll);
  const draftMarks = useQueries(
    draftMarkQueries(
      api.drafts.listMarks,
      "drafts",
      (repos ?? []).map((repo) => repo._id),
    ),
  );
  const draftSessionIds = new Set<string>(Object.values(draftMarks).flatMap(markedSessionIds));
  const router = useRouter();
  const sessionActions = useSessionActions();
  const projectActions = useProjectActions({ repos: repos ?? [], users });
  const largerText = useLargerText();
  const insets = useSafeAreaInsets();
  const { sections, toggleOpen, toggleExpanded } = useListSections(repos ?? [], rows ?? []);
  const showApp = settings.groupBy === "status";
  const markDone = SESSION_ACTION_ITEMS.markDone;

  if (repos === undefined || rows === undefined) return null;
  if (repos.length === 0) {
    return <EmptyState icon={IconTerminal2} title="No repos" description="Connect a repo on the web. It shows up here." />;
  }
  return (
    <>
      <SectionList<WorkRow, ListSection>
        sections={sections}
        keyExtractor={(row) => row._id}
        stickySectionHeadersEnabled={false}
        {...LIST_WINDOW}
        ListHeaderComponent={
          <BoardButton onPress={() => onViewChange("board")} />
        }
        renderSectionHeader={({ section }) => {
          if (section.kind === "status") return <SectionLabel section={section.key} />;
          const label = repoDisplayLabel(section.repo);
          return (
            <AppGroupHeader
              repo={section.repo}
              label={label}
              open={section.open}
              live={section.rows.filter((row) => workItemSandbox(row) === "active").length}
              onToggle={() => toggleOpen(section.key)}
              newLabel={`New session in ${label}`}
              onNew={() => router.push({ pathname: "/session/new", params: { repoId: section.repo._id } })}
            />
          );
        }}
        ItemSeparatorComponent={ListDivider}
        renderItem={({ item: row }) =>
          row.kind === "project" ? (
            <ProjectListRow row={row} showApp={showApp} onLongPress={() => projectActions.openSheet(row.project)} />
          ) : (
            <SessionListRow
              row={row}
              hasDraft={draftSessionIds.has(row._id)}
              showApp={showApp}
              onOpenMenu={(target: WorkSessionRow) => sessionActions.openSheet(sessionActionTarget(target))}
              swipe={{ key: "markDone", label: markDone.label, icon: markDone.icon, tone: "default" }}
              onSwipe={(target: WorkSessionRow) => sessionActions.run("markDone", sessionActionTarget(target))}
            />
          )
        }
        renderSectionFooter={({ section }) =>
          section.kind === "app" && section.open ? (
            <AppGroupFooter
              expanded={section.expanded}
              hiddenCount={section.rows.length - section.data.length}
              onToggle={() => toggleExpanded(section.key)}
            />
          ) : null
        }
        onScrollBeginDrag={closeSwipeRows}
        contentContainerStyle={{ paddingBottom: tabBarReserve(largerText, insets.bottom) }}
      />
      {sessionActions.dialogs}
      {projectActions.dialogs}
    </>
  );
}

function BoardButton({ onPress }: { onPress: () => void }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      hitSlop={6}
      className="mx-4 mt-2 h-9 flex-row items-center gap-1.5 self-start rounded-full px-3.5 active:opacity-70"
      style={{ backgroundColor: theme.muted }}
    >
      <IconLayoutKanban size={16} color={theme.foreground} />
      <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
        Board
      </Text>
    </Pressable>
  );
}

function SectionLabel({ section }: { section: WorkSection }) {
  return (
    <View className="min-h-11 justify-center px-4 pt-2">
      <Text accessibilityRole="header" className="font-instrument-sans text-xs" style={{ color: EVA_THEME[useScheme()].mutedForeground }}>
        {WORK_SECTION_LABELS[section]}
      </Text>
    </View>
  );
}

function useListSections(repos: WorkApp[], rows: WorkRow[]) {
  const [settings] = useWorkListSettings();
  const sandboxHidden = useSimpleViewPart("sandboxControls");
  const [closed, toggleOpen] = closedAppGroups.useSet("all");
  const [expandedKeys, setExpandedKeys] = useState<ReadonlySet<string>>(new Set());
  const order = settings.sessionSortOrder;
  const sections: ListSection[] =
    settings.groupBy === "status"
      ? workSections(rows, { order, sandboxHidden, unreadOf: liveUnread }).map((section) => ({
          kind: "status",
          key: section.key,
          data: section.rows,
        }))
      : workAppGroups(repos, rows, { appOrder: settings.appSortOrder, order }).flatMap(({ repo, projects, sessions }) => {
          const all = [...projects, ...sessions];
          if (all.length === 0) return [];
          const open = !closed.has(repo._id);
          const expanded = expandedKeys.has(repo._id);
          const count = settings.sessionPreviewCount;
          const shown = expanded ? all : [...projects.slice(0, count), ...sessions.slice(0, count)];
          return [{ kind: "app", key: repo._id, repo, rows: all, data: open ? shown : [], open, expanded }];
        });
  return {
    sections,
    toggleOpen,
    toggleExpanded: (key: string) =>
      setExpandedKeys((previous) => {
        const next = new Set(previous);
        if (!next.delete(key)) next.add(key);
        return next;
      }),
  };
}

function AppGroupFooter({ expanded, hiddenCount, onToggle }: { expanded: boolean; hiddenCount: number; onToggle: () => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  if (!expanded && hiddenCount === 0) return <View className="pb-1" />;
  return (
    <View className="pb-1">
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        onPress={onToggle}
        className="min-h-11 flex-row items-center gap-3 px-4 active:opacity-70"
      >
        <View className="w-[18px] items-center">
          <IconDots size={12} color={muted} />
        </View>
        <Text className="font-instrument-sans-medium text-sm" style={{ color: muted, fontWeight: "500" }}>
          {expanded ? "Show less" : `Show more (${hiddenCount})`}
        </Text>
      </Pressable>
    </View>
  );
}

function markedSessionIds(result: FunctionReturnType<typeof api.drafts.listMarks> | Error | undefined): Id<"sessions">[] {
  return result === undefined || result instanceof Error ? [] : result.sessionIds;
}
