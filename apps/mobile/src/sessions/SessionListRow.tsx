import { entityHref, prStateLabel, prStateTone, sessionActivityAt, type PrState, type PrStateTone } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { WorkSessionRow } from "@eva/shared/workRows";
import { IconGitPullRequest, IconPencil } from "@vvedantb/native-ui/icons";
import { SwipeableRow, swipeActionsAccessibility, type SwipeAction } from "@vvedantb/native-ui/primitives";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import type { SessionActionTarget } from "@/sessions/useSessionActions";
import dayjs from "dayjs";
import { displayTitle } from "@/ui/format";
import { RepoLogo } from "@/ui/RepoLogo";
import { RowStatus } from "@/ui/RowStatus";
import { RowText, RowTime } from "@/ui/RowTime";
import { LIST_ROW_CLASS } from "@/ui/listRow";
import { type Scheme, useScheme } from "@/ui/theme";
import { chatHref } from "@/ui/screenTabs";

export function sessionActionTarget({ session, repo }: WorkSessionRow): SessionActionTarget {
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
    computerId: session.computerId,
    controlsComputer: session.controlsComputer,
    board: session,
  };
}

const PR_TONE_COLOUR: Record<PrStateTone, keyof (typeof EVA_THEME)["light"]> = {
  success: "success",
  codeReview: "statusCodeReview",
  destructive: "destructive",
  muted: "mutedForeground",
};

export function SessionListRow({
  row,
  hasDraft,
  showApp,
  onOpenMenu,
  swipe,
  onSwipe,
}: {
  row: WorkSessionRow;
  hasDraft: boolean;
  showApp: boolean;
  onOpenMenu: (row: WorkSessionRow) => void;
  swipe: Omit<SwipeAction, "onPress">;
  onSwipe: (row: WorkSessionRow) => ReturnType<SwipeAction["onPress"]>;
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
        onPress={() => router.push(chatHref(session._id))}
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
            <RepoLogo logoUrl={row.repo.logoUrl} computerId={row.repo.computerId} size={18} />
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
          <IconPencil size={12} color={muted} title="Unsent message" />
        ) : null}
        {session.prUrl ? <PrIcon state={session.prState} scheme={scheme} /> : null}
        {session.scheduledAt === undefined ? (
          <RowTime at={sessionActivityAt(session)} />
        ) : (
          <RowText>{dayjs(session.scheduledAt).format("MMM D, h:mm A")}</RowText>
        )}
      </Pressable>
    </SwipeableRow>
  );
}

export function PrIcon({ state, scheme, size = 14 }: { state: PrState | undefined; scheme: Scheme; size?: number }) {
  return (
    <IconGitPullRequest
      size={size}
      color={EVA_THEME[scheme][PR_TONE_COLOUR[prStateTone(state)]]}
      title={`PR: ${prStateLabel(state)}`}
    />
  );
}
