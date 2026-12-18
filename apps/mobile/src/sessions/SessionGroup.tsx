import type { api } from "@eva/backend";
import {
  entityHref,
  prStateLabel,
  prStateTone,
  sessionListSections,
  repoDisplayLabel,
  sessionActivityAt,
  sortSessionsForSidebar,
  type PrState,
  type PrStateTone,
  type SessionListEntry,
  type SessionListGrouping,
  type SessionSortOrder,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import { IconDots, IconGitPullRequest, IconPencil } from "@tabler/icons-react-native";
import { SwipeableRow, swipeActionsAccessibility, type SwipeAction } from "@vvedantb/native-ui/primitives";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { SessionActionTarget } from "@/sessions/useSessionActions";
import { persistedIdSet } from "@/storage/persistedStore";
import { displayTitle } from "@/ui/format";
import { RepoLogo } from "@/ui/RepoLogo";
import { RowStatus } from "@/ui/RowStatus";
import { RowTime } from "@/ui/RowTime";
import { LIST_ROW_CLASS } from "@/ui/listRow";
import { type Scheme, useScheme } from "@/ui/theme";

const closedSessionGroups = persistedIdSet("sessionGroupsClosed");

/** One row of the web `sessions.list` / `sessions.listArchived`. */
export type SessionListItem = FunctionReturnType<typeof api.sessions.list>[number];
export type RepoRow = FunctionReturnType<typeof api.githubRepos.list>[number];
/** The web Sessions sidebar's sections (`sessionListEntries`) over those rows. */
export type SessionEntry = SessionListEntry<SessionListItem, RepoRow>;

/** One drawn row: the session and the app whose list it sits in. */
export type SessionRow = { session: SessionListItem; repo: RepoRow };

/** The row menu's target: the web path is the session's own app (`linkedFrom` on a linked-in row). */
export function sessionActionTarget({ session, repo }: SessionRow): SessionActionTarget {
  return {
    sessionId: session._id,
    title: session.title,
    archived: session.archived,
    webPath: entityHref("session", session.linkedFrom ?? repo, session.numId),
    branchName: session.branchName,
    prUrl: session.prUrl,
    prState: session.prState,
    repoId: repo._id,
    sandboxId: session.sandboxId,
    isExecuting: session.isExecuting,
  };
}


const PR_TONE_COLOUR: Record<PrStateTone, keyof (typeof EVA_THEME)["light"]> = {
  success: "success",
  codeReview: "statusCodeReview",
  destructive: "destructive",
  muted: "mutedForeground",
};

/**
 * One section of the Sessions list: an app (its rows, the ones drawn now
 * (`data`) and its fold state), or a status section (`sessionListSections`),
 * always open and drawn in full, unlabelled for the merged Awake and Asleep
 * rows when the sandbox is hidden.
 */
export type SessionGroupSection = {
  key: string;
  rows: SessionRow[];
  data: SessionRow[];
  open: boolean;
  expanded: boolean;
} & ({ kind: "app"; entry: SessionEntry; label: string } | { kind: "status"; label: string | undefined });

function entryRows(entry: SessionEntry, order: SessionSortOrder): SessionRow[] {
  return sortSessionsForSidebar(entry.sessions ?? [], order).map((session) => ({
    session,
    repo: entry.repo,
  }));
}

/**
 * The Sessions list as `SectionList` sections. By app (`groupBy` "app"): in
 * the web sidebar's order (`sessionListEntries`: apps sorted by their newest
 * row); apps start open (the web opens only the URL's app; this tab has
 * none), and an app with no rows in this list mode is left out (the web
 * draws its empty copy in the group); each shows "Visible threads" rows
 * (three by default), and "Show more" shows the rest. By status
 * (`sessionListSections`): Needs you, Working, Awake and Asleep, each only
 * when it has rows.
 */
export function useSessionGroups(
  entries: SessionEntry[] | undefined,
  {
    sessionSortOrder,
    sessionPreviewCount,
    groupBy,
  }: { sessionSortOrder: SessionSortOrder; sessionPreviewCount: number; groupBy: SessionListGrouping },
) {
  const sandboxHidden = useSimpleViewPart("sandboxControls");
  const [toggled, toggleClosed] = closedSessionGroups.useSet("all");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const fold = (key: string, rows: SessionRow[], open: boolean) => {
    const isExpanded = expanded.has(key);
    return {
      key,
      rows,
      data: open ? (isExpanded ? rows : rows.slice(0, sessionPreviewCount)) : [],
      open,
      expanded: isExpanded,
    };
  };
  const all = entries ?? [];
  const sections: SessionGroupSection[] =
    groupBy === "status"
      ? sessionListSections(all, sessionSortOrder, sandboxHidden).map((section) => ({
          key: section.key,
          rows: section.rows,
          data: section.rows,
          open: true,
          expanded: false,
          kind: "status",
          label: section.label,
        }))
    : all.flatMap((entry) => {
        const rows = entryRows(entry, sessionSortOrder);
        if (rows.length === 0) return [];
        return [
          { ...fold(entry._id, rows, !toggled.has(entry._id)), kind: "app", entry, label: repoDisplayLabel(entry.repo) },
        ];
      });
  const flip = (set: ReadonlySet<string>, key: string) => {
    const next = new Set(set);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    return next;
  };
  return {
    sections,
    toggleOpen: toggleClosed,
    toggleExpanded: (key: string) => setExpanded(flip(expanded, key)),
  };
}

/**
 * Under an open group's rows: the web `SessionListShowMore` past "Visible threads" rows
 * (medium muted, a 12 dots icon in the 18 status slot), a 44 high row, then
 * the group's `pb-1`. The label is `text-sm` (the web `text-xs`), as the
 * header. A folded group has neither.
 */
export function SessionGroupFooter({ section, onToggleExpanded }: { section: SessionGroupSection; onToggleExpanded: () => void }) {
  const muted = EVA_THEME[useScheme()].mutedForeground;
  if (!section.open) return null;
  const hiddenCount = section.rows.length - section.data.length;
  return (
    <View className="pb-1">
      {section.expanded || hiddenCount > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: section.expanded }}
          onPress={onToggleExpanded}
          className="min-h-11 flex-row items-center gap-3 px-4 active:opacity-70"
        >
          <View className="w-[18px] items-center">
            <IconDots size={12} color={muted} />
          </View>
          <Text
            className="font-instrument-sans-medium text-sm"
            style={{ color: muted, fontWeight: "500" }}
          >
            {section.expanded ? "Show less" : `Show more (${hiddenCount})`}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
}

/**
 * The web `SidebarSessionItem` row (status, title, PR icon, age) at the
 * Inbox row's size, for a thumb: 56 high, a 14 title in the foreground, the
 * age in the Inbox `text-xs`. The web drawer's 30 high rows were too tight to
 * tap. A long press opens its menu (the web right-click).
 */
export function SessionListRow({
  row,
  hasDraft,
  showApp = false,
  onOpenMenu,
  swipe,
  onSwipe,
}: {
  row: SessionRow;
  hasDraft: boolean;
  showApp?: boolean;
  onOpenMenu: (row: SessionRow) => void;
  swipe: Omit<SwipeAction, "onPress">;
  onSwipe: (row: SessionRow) => ReturnType<SwipeAction["onPress"]>;
}) {
  const { session } = row;
  const onLongPress = () => onOpenMenu(row);
  const swipeAction: SwipeAction = { ...swipe, onPress: () => onSwipe(row) };
  const router = useRouter();
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  const swipeA11y = swipeActionsAccessibility([swipeAction]);
  return (
    <SwipeableRow trailingActions={[swipeAction]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={displayTitle(session.title)}
        onPress={() => router.push({ pathname: "/chat/[target]", params: { target: session._id } })}
        onLongPress={onLongPress}
        accessibilityActions={[{ name: "longpress", label: "Session actions" }, ...swipeA11y.accessibilityActions]}
        onAccessibilityAction={(event) => {
          if (event.nativeEvent.actionName === "longpress") onLongPress();
          else swipeA11y.onAccessibilityAction(event);
        }}
        className={LIST_ROW_CLASS}
      >
        {showApp && !session.isAwaitingAnswer && !session.isExecuting ? (
          <View className="w-[18px] items-center">
            <RepoLogo logoUrl={row.repo.logoUrl} size={14} />
          </View>
        ) : (
          <RowStatus
            awaitingAnswer={session.isAwaitingAnswer}
            working={session.isExecuting}
            tone={session.status === "active" ? "active" : "cancelled"}
          />
        )}
        <Text
          numberOfLines={1}
          className="font-instrument-sans flex-1 text-sm"
          style={{ color: EVA_THEME[scheme].foreground }}
        >
          {displayTitle(session.title)}
        </Text>
        {session.hasUnread && !session.isExecuting ? (
          <View accessibilityLabel="Unread" className="size-1.5 rounded-full" style={{ backgroundColor: EVA_THEME[scheme].primary }} />
        ) : hasDraft ? (
          <IconPencil size={12} color={muted} accessibilityLabel="Unsent message" />
        ) : null}
        {session.prUrl ? <PrIcon state={session.prState} scheme={scheme} /> : null}
        <RowTime at={sessionActivityAt(session)} />
      </Pressable>
    </SwipeableRow>
  );
}

/** The web `SessionPrIcon`: a pull-request icon in the PR state's tone, at 14 to sit with the 14 title. */
export function PrIcon({ state, scheme, size = 14 }: { state: PrState | undefined; scheme: Scheme; size?: number }) {
  return (
    <IconGitPullRequest
      size={size}
      color={EVA_THEME[scheme][PR_TONE_COLOUR[prStateTone(state)]]}
      accessibilityLabel={`PR: ${prStateLabel(state)}`}
    />
  );
}
