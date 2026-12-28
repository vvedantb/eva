import { api, type Id } from "@eva/backend";
import { useNow } from "@eva/shared/clock";
import { chatComputer, COMPUTER_CLOCK_MS } from "@eva/shared/computers";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { StatusDot } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

export type ChatComputer = NonNullable<ReturnType<typeof chatComputer>>;

/** The computer a chat runs on, or null for a chat in the cloud. */
export function useChatComputer(sessionId: Id<"sessions"> | undefined): ChatComputer | null {
  const machine = useQuery(api.sessions.machine, sessionId ? { id: sessionId } : "skip");
  const now = useNow(COMPUTER_CLOCK_MS);
  return chatComputer(machine, now);
}

/** The computer's name and whether it is online, under the chat's title. */
export function ChatComputerBadge({ computer }: { computer: ChatComputer }) {
  const theme = EVA_THEME[useScheme()];
  const router = useRouter();
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${computer.name}: ${computer.status}`}
      onPress={() => router.push("/settings/computers")}
      hitSlop={8}
      className="flex-row items-center gap-1.5 self-start active:opacity-70"
    >
      <StatusDot tone={computer.tone} />
      <Text numberOfLines={1} className="font-instrument-sans shrink text-xs" style={{ color: theme.mutedForeground }}>
        {computer.name}
      </Text>
    </Pressable>
  );
}

/** Says above the message box that new messages wait for the computer. */
export function ComputerOfflineBanner({ computer, waits }: { computer: ChatComputer; waits: string }) {
  const theme = EVA_THEME[useScheme()];
  return (
    <View
      accessibilityLiveRegion="polite"
      className="mx-3 mb-2 flex-row items-center gap-2 rounded-xl px-3 py-2"
      style={{ backgroundColor: theme.muted }}
    >
      <StatusDot tone={computer.tone} />
      <Text className="font-instrument-sans min-w-0 flex-1 text-xs" style={{ color: theme.foreground }}>
        {waits}
      </Text>
    </View>
  );
}
