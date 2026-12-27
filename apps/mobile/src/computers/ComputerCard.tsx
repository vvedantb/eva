import { api } from "@eva/backend";
import { MID_TURN_SLEEP_HINT, SLEEP_EVA_LABEL } from "@eva/shared";
import {
  COMPUTER_DOT_TONE,
  computerStats,
  computerStatus,
  computerSystemLabel,
  sandboxesRunningLabel,
} from "@eva/shared/computers";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { IconChevronDown, IconChevronRight, IconDots, IconPlayerStop } from "@tabler/icons-react-native";
import { Badge, StatusDot } from "@vvedantb/native-ui/primitives";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { toast } from "@vvedantb/native-ui/toast";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";
import { chatHref } from "@/ui/screenTabs";

type AwakeChat = FunctionReturnType<typeof api.computers.awakeChats>[number];

export function ComputerCard({
  computer,
  isDefault,
  chats,
  now,
  onOpenMenu,
}: {
  computer: FunctionReturnType<typeof api.computers.list>[number];
  isDefault: boolean;
  chats: AwakeChat[];
  now: number;
  onOpenMenu: () => void;
}) {
  const theme = EVA_THEME[useScheme()];
  const [open, setOpen] = useState(false);
  const status = computerStatus(computer, now);
  const system = computerSystemLabel(computer, now);
  const stats = computerStats(computer, now);
  const Chevron = open ? IconChevronDown : IconChevronRight;
  return (
    <View className="gap-2 px-4 py-3">
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${computer.name}, ${status.label}`}
        accessibilityHint="Rename, make default or remove"
        onPress={onOpenMenu}
        className="flex-row items-start gap-3 active:opacity-70"
      >
        <View className="min-w-0 flex-1 gap-1">
          <View className="flex-row items-center gap-2">
            <StatusDot tone={COMPUTER_DOT_TONE[status.kind]} size="md" />
            <Text
              numberOfLines={1}
              className="font-instrument-sans-medium shrink text-sm"
              style={{ color: theme.foreground, fontWeight: "500" }}
            >
              {computer.name}
            </Text>
            {isDefault ? <Badge variant="secondary" textClassName="text-xs">Default</Badge> : null}
          </View>
          <Text
            className="font-instrument-sans text-xs"
            style={{ color: status.kind === "failed" ? theme.destructive : theme.mutedForeground }}
          >
            {status.label}
          </Text>
          {stats.length > 0 ? (
            <View className="flex-row flex-wrap gap-x-6 gap-y-1 py-1">
              {stats.map(({ label, value }) => (
                <View key={label}>
                  <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                    {label}
                  </Text>
                  <Text
                    className="font-instrument-sans text-sm"
                    style={{ color: theme.foreground, fontVariant: ["tabular-nums"] }}
                  >
                    {value}
                  </Text>
                </View>
              ))}
            </View>
          ) : null}
          {system ? (
            <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
              {system}
            </Text>
          ) : null}
        </View>
        <IconDots size={16} color={theme.mutedForeground} />
      </Pressable>
      {chats.length > 0 ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          onPress={() => setOpen(!open)}
          className="min-h-11 flex-row items-center gap-1 active:opacity-70"
        >
          <Chevron size={14} color={theme.mutedForeground} />
          <Text className="font-instrument-sans-medium text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            {sandboxesRunningLabel(chats.length)}
          </Text>
        </Pressable>
      ) : null}
      {open && chats.length > 0 ? (
        <View className="rounded-xl py-1" style={{ backgroundColor: withAlpha(theme.muted, 0.6) }}>
          {chats.map((chat) => (
            <AwakeChatRow key={chat.sessionId} chat={chat} />
          ))}
        </View>
      ) : null}
    </View>
  );
}

function AwakeChatRow({ chat }: { chat: AwakeChat }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  const stop = useMutation(api.sessions.stopWorkSandbox);
  return (
    <View className="flex-row items-center gap-2 pl-3">
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={`Open ${chat.title}`}
        onPress={() => router.push(chatHref(chat.sessionId))}
        className="min-h-11 min-w-0 flex-1 justify-center active:opacity-70"
      >
        <Text numberOfLines={1} className="font-instrument-sans text-sm" style={{ color: theme.foreground }}>
          {chat.title}
        </Text>
        <Text numberOfLines={1} className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {chat.repoLabel}
        </Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${SLEEP_EVA_LABEL}: ${chat.title}`}
        accessibilityHint={chat.working ? MID_TURN_SLEEP_HINT : undefined}
        accessibilityState={{ disabled: chat.working }}
        onPress={() => {
          if (chat.working) {
            toast(MID_TURN_SLEEP_HINT);
            return;
          }
          stop({ target: { sessionId: chat.sessionId } }).catch(() =>
            toast.error("Couldn't stop sandbox", { id: "computer-chat-stop" }),
          );
        }}
        className="h-11 w-11 items-center justify-center rounded-full active:opacity-70"
        style={{ opacity: chat.working ? 0.45 : 1 }}
      >
        <IconPlayerStop size={16} color={theme.destructive} />
      </Pressable>
    </View>
  );
}
