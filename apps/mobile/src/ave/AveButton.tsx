import { api } from "@eva/backend";
import { AVE_COPY } from "@eva/shared/ave";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { HeaderIconButton } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { useRouter } from "expo-router";
import { Text, View } from "react-native";
import { useAveUnread } from "@/ave/aveUnread";
import { AveMark } from "@/ave/AveMark";
import { useScheme } from "@/ui/theme";

/**
 * The web phone-width header's Manager Ave button: Ave's mark, a green pip
 * while Ave works, and in the bottom corner the count of routed questions
 * waiting on you, else a dot for an unread reply. Opens the Ave chat.
 */
export function AveButton() {
  const router = useRouter();
  const theme = EVA_THEME[useScheme()];
  const working = useQuery(api.ave.getThread, {})?.status === "running";
  const waiting = useQuery(api.routedThreads.countWaitingForMe, {}) ?? 0;
  const unread = useAveUnread();
  const label = [
    AVE_COPY.title,
    working ? "working" : undefined,
    waiting > 0 ? `${waiting} ${waiting === 1 ? "question" : "questions"} for you` : unread ? "new reply" : undefined,
  ]
    .filter(Boolean)
    .join(", ");
  return (
    <View>
      <HeaderIconButton label={label} onPress={() => router.push("/ave")}>
        <AveMark size={22} />
      </HeaderIconButton>
      {working ? (
        <View
          pointerEvents="none"
          className="absolute right-1 top-1 size-2.5 rounded-full"
          style={{ backgroundColor: theme.success, borderWidth: 2, borderColor: theme.background }}
        />
      ) : null}
      {waiting > 0 ? (
        <View
          pointerEvents="none"
          className="absolute -bottom-0.5 -right-0.5 h-[18px] min-w-[18px] items-center justify-center rounded-full px-1"
          style={{ backgroundColor: theme.primary }}
        >
          <Text className="font-instrument-sans-semibold text-[11px]" style={{ color: theme.primaryForeground, fontWeight: "600" }}>
            {waiting > 99 ? "99+" : waiting}
          </Text>
        </View>
      ) : unread ? (
        <View pointerEvents="none" className="absolute bottom-0.5 right-0.5 size-3 rounded-full" style={{ backgroundColor: theme.primary }} />
      ) : null}
    </View>
  );
}
