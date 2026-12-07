import type { api } from "@eva/backend";
import {
  entityHref,
  prStateLabel,
  prStateTone,
  repoDisplayLabel,
  sessionActivityAt,
  sortSessionsForSidebar,
  type PrState,
  type PrStateTone,
  type SessionListEntry,
  type SessionSortOrder,
} from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconDots, IconGitPullRequest, IconPencil } from "@tabler/icons-react-native";
import { SwipeableRow, swipeActionsAccessibility, type SwipeAction } from "@vvedantb/native-ui/primitives";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import type { SessionActionTarget } from "@/sessions/useSessionActions";
import { persistedIdSet } from "@/storage/persistedStore";
import { displayTitle, timeAgo } from "@/ui/format";
import { RowStatus } from "@/ui/RowStatus";
import { type Scheme, useScheme, XS_TRACKING } from "@/ui/theme";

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

/** One section of the Sessions list (an app): its rows, the ones drawn now (`data`) and its fold state. */
export type SessionGroupSection = {
  key: string;
  entry: SessionEntry;
  label: string;
  rows: SessionRow[];
  data: SessionRow[];
  open: boolean;
  expanded: boolean;
};

function entryRows(entry: SessionEntry, order: SessionSortOrder): SessionRow[] {
  return sortSessionsForSidebar(entry.sessions ?? [], order).map((session) => ({
    session,
    repo: entry.repo,
  }));
}

/**
 * The Sessions list as `SectionList` sections, in the web sidebar's order
 * (`sessionListEntries`: apps sorted by their newest row), with the web fold
 * state: apps start open (the web opens only the URL's app; this tab has none),
 * with "Visible threads" rows (three by default), and "Show more" shows the rest. An app with no rows in
 * this list mode is left out (the web draws its empty copy in the group).
 */
export function useSessionGroups(
  entries: SessionEntry[] | undefined,
  { sessionSortOrder, sessionPreviewCount }: { sessionSortOrder: SessionSortOrder; sessionPreviewCount: number },
) {
  const [closed, toggleClosed] = closedSessionGroups.useSet("all");
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(new Set());
  const sections: SessionGroupSection[] = (entries ?? []).flatMap((entry) => {
    const rows = entryRows(entry, sessionSortOrder);
    if (rows.length === 0) return [];
    const open = !closed.has(entry._id);
    const isExpanded = expanded.has(entry._id);
    return [
      {
        key: entry._id,
        entry,
        label: repoDisplayLabel(entry.repo),
        rows,
        data: open ? (isExpanded ? rows : rows.slice(0, sessionPreviewCount)) : [],
        open,
        expanded: isExpanded,
      },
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
  onOpenMenu,
  swipe,
  onSwipe,
}: {
  row: SessionRow;
  hasDraft: boolean;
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
        className="min-h-14 flex-row items-center gap-3 px-4 active:opacity-70"
      >
        <RowStatus
          awaitingAnswer={session.isAwaitingAnswer}
          working={session.isExecuting}
          tone={session.status === "active" ? "active" : "cancelled"}
        />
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
        <Text
          className="font-instrument-sans text-xs"
          style={{ color: muted, letterSpacing: XS_TRACKING, fontVariant: ["tabular-nums"] }}
        >
          {timeAgo(sessionActivityAt(session))}
        </Text>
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
