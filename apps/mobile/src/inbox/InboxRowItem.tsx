import { api, type Id } from "@eva/backend";
import { getNotificationAppearance } from "@eva/shared";
import { EVA_THEME } from "@eva/shared/evaTheme";
import type { InboxRow } from "@eva/shared/inbox";
import { IconX } from "@tabler/icons-react-native";
import {
  Avatar,
  AvatarFallback,
  Button,
  SwipeableRow,
  swipeActionsAccessibility,
  type SwipeAction,
} from "@vvedantb/native-ui/primitives";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import * as WebBrowser from "expo-web-browser";
import { Pressable, Text, View } from "react-native";
import { openAppLink } from "@/push/openLink";
import { timeAgo } from "@/ui/format";
import { RepoLogo } from "@/ui/RepoLogo";
import { useScheme, XS_TRACKING } from "@/ui/theme";
import { NOTIFICATION_ICONS, toneColors } from "./notificationAppearance";

export type InboxRepo = { label: string; logoUrl?: string | null };

export function InboxRowItem({
  row,
  repo,
  onDismiss,
}: {
  row: InboxRow;
  repo: InboxRepo | undefined;
  onDismiss: (id: Id<"notifications">) => Promise<void>;
}) {
  const scheme = useScheme();
  const muted = EVA_THEME[scheme].mutedForeground;
  const open = () =>
    openAppLink({ chatTarget: row.chatTarget, threadRootId: row.threadRootId, href: row.href, repoId: row.repoId });
  const { dismissId } = row;
  const actions: SwipeAction[] = dismissId
    ? [{ key: "dismiss", label: "Dismiss", icon: IconX, onPress: () => onDismiss(dismissId), exits: true }]
    : [];
  const appearance = row.notice ? getNotificationAppearance(row.notice) : undefined;
  const Glyph = appearance ? NOTIFICATION_ICONS[appearance.icon] : undefined;
  const tone = appearance ? toneColors(appearance.tone, scheme) : undefined;
  return (
    <SwipeableRow trailingActions={actions} enabled={actions.length > 0}>
      <View className="flex-row items-center gap-3 px-4">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={row.title}
          {...swipeActionsAccessibility(actions)}
          onPress={open}
          className="min-w-0 flex-1 flex-row items-center gap-3 py-3 active:opacity-70"
        >
          <View className="w-1.5 items-center">
            {row.unread ? (
              <View className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: EVA_THEME[scheme].primary }} />
            ) : null}
          </View>
          {repo ? (
            <RepoMark repo={repo} />
          ) : Glyph && tone ? (
            <Avatar size={32} style={{ backgroundColor: EVA_THEME[scheme].muted }}>
              <AvatarFallback style={{ backgroundColor: tone.tint }}>
                <Glyph size={16} color={tone.glyph} />
              </AvatarFallback>
            </Avatar>
          ) : null}
          <View className="min-w-0 flex-1">
            <View className="min-w-0 flex-row items-center gap-1.5">
              <Text
                numberOfLines={1}
                className={row.unread ? "min-w-0 flex-1 font-instrument-sans-medium text-sm" : "min-w-0 flex-1 font-instrument-sans text-sm"}
                style={row.unread ? { color: EVA_THEME[scheme].foreground, fontWeight: "500" } : { color: muted }}
              >
                {row.title}
              </Text>
            </View>
            {row.detail ? (
              <Text
                numberOfLines={1}
                className="font-instrument-sans text-xs leading-relaxed"
                style={{ color: muted, letterSpacing: XS_TRACKING }}
              >
                {row.detail}
              </Text>
            ) : null}
          </View>
        </Pressable>
        <InboxRowAction row={row} onOpen={open} />
        <Text
          className="font-instrument-sans text-xs"
          style={{ color: muted, letterSpacing: XS_TRACKING, fontVariant: ["tabular-nums"] }}
        >
          {timeAgo(row.at)}
        </Text>
        {Glyph && tone && appearance ? (
          <Glyph size={16} color={tone.glyph} accessibilityLabel={appearance.label} />
        ) : null}
      </View>
    </SwipeableRow>
  );
}

function RepoMark({ repo }: { repo: InboxRepo }) {
  const scheme = useScheme();
  return (
    <RepoLogo
      logoUrl={repo.logoUrl}
      size={28}
      fallback={
        <View className="h-7 w-7 items-center justify-center rounded-full" style={{ backgroundColor: EVA_THEME[scheme].muted }}>
          <Text className="font-instrument-sans-medium text-xs" style={{ color: EVA_THEME[scheme].mutedForeground, fontWeight: "500" }}>
            {repo.label.charAt(0).toUpperCase()}
          </Text>
        </View>
      }
    />
  );
}

function InboxRowAction({ row, onOpen }: { row: InboxRow; onOpen: () => void }) {
  const retry = useMutation(api.sessions.startExecution);
  const { prUrl, sessionId } = row;
  if (row.action === "reply" || row.action === "answer") {
    return (
      <Button size="sm" variant="outline" fullWidth={false} onPress={onOpen}>
        {row.action === "reply" ? "Reply" : "Answer"}
      </Button>
    );
  }
  if (row.action === "review" && prUrl) {
    return (
      <Button size="sm" fullWidth={false} onPress={() => void WebBrowser.openBrowserAsync(prUrl)}>
        Open PR
      </Button>
    );
  }
  if (row.action === "retry" && sessionId) {
    return (
      <Button
        size="sm"
        variant="outline"
        fullWidth={false}
        onPress={() => retry({ id: sessionId }).catch(() => toast.error("Couldn't retry the task", { id: "inbox-retry" }))}
      >
        Retry
      </Button>
    );
  }
  return null;
}
