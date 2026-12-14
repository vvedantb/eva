import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { participantNames, ROUTED_COPY, routedStatusLabel, routedStatusTone } from "@eva/shared/routedThreads";
import { Badge } from "@vvedantb/native-ui/primitives";
import { useQuery } from "convex/react";
import { Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * The web `RoutedThreadsBanner` above a session's composer: the questions Eva
 * routed to teammates from this chat, with each one's status and who was
 * asked. Status only: teammates answer in Manager Ave and their reply lands
 * here as a message. Behind the `askTeammates` experimental flag, as the web.
 */
export function RoutedThreadsBanner({ sessionId }: { sessionId: Id<"sessions"> | undefined }) {
  const theme = EVA_THEME[useScheme()];
  const askTeammates = useQuery(api.auth.getExperimentalFlags, {})?.askTeammates === true;
  const threads = useQuery(
    api.routedThreads.listBySource,
    askTeammates && sessionId ? { sourceKind: "session", sourceId: sessionId } : "skip",
  );
  if (!threads || threads.length === 0) return null;
  return (
    <View className="mx-3 mb-2 rounded-2xl border px-3 py-2" style={{ borderColor: theme.border, backgroundColor: theme.card }}>
      <Text className="font-instrument-sans-medium mb-1.5 text-xs" style={{ color: theme.mutedForeground, fontWeight: "500" }}>
        {ROUTED_COPY.bannerTitle}
      </Text>
      {threads.map((thread) => (
        <View key={thread._id} className="flex-row items-center gap-2 px-1.5 py-1.5">
          <Badge variant={routedStatusTone(thread.status)} textClassName="text-xs">
            {routedStatusLabel(thread.status)}
          </Badge>
          <Text numberOfLines={1} className="font-instrument-sans-medium min-w-0 flex-1 text-sm" style={{ color: theme.foreground, fontWeight: "500" }}>
            {thread.title}
          </Text>
          <Text numberOfLines={1} className="font-instrument-sans shrink-0 text-xs" style={{ color: theme.mutedForeground }}>
            {participantNames(thread.participants)}
          </Text>
        </View>
      ))}
    </View>
  );
}
