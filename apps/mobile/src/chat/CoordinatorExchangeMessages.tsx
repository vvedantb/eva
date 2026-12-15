import { api } from "@eva/backend";
import { coordinatorLineShowsEva, coordinatorMessageSender } from "@eva/shared/coordinatorExchange";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { MessageContent } from "@vvedantb/native-ui/ai";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { IconMessages } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { Text, View } from "react-native";
import { EvaReply } from "@/chat/TeammateTurn";
import { IconEva } from "@vvedantb/native-ui/brand";
import { useScheme } from "@/ui/theme";

/**
 * Every message between a project's coordinator and one task, read-only, as
 * the web `CoordinatorExchangeMessages`. Shown in the "View message" sheet of
 * a "Message from" line. The coordinator's messages sit on Eva's side, the
 * task's on the other.
 */
export function CoordinatorExchangeMessages({ taskId }: { taskId: string }) {
  const theme = EVA_THEME[useScheme()];
  const exchange = useQuery(api.projects.coordinatorExchange, { taskId });
  if (exchange === undefined) return <CenteredSpinner label="Loading messages" />;
  if (exchange === null || exchange.messages.length === 0) {
    return <EmptyState icon={IconMessages} title="No messages yet." />;
  }
  return (
    <View className="gap-3">
      {exchange.messages.map((message) => {
        const fromCoordinator = coordinatorLineShowsEva(message.direction);
        return (
          <View key={message._id} className={fromCoordinator ? "gap-1 self-start" : "gap-1 self-end"} style={fromCoordinator ? { width: "95%" } : { maxWidth: "95%" }}>
            <View className={fromCoordinator ? "flex-row items-center gap-1.5" : "flex-row items-center gap-1.5 self-end"}>
              {fromCoordinator ? <IconEva title="Eva" size={14} /> : null}
              <Text numberOfLines={1} className="font-instrument-sans-medium shrink text-xs" style={{ color: theme.foreground }}>
                {coordinatorMessageSender(message.direction, exchange.task)}
              </Text>
              <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
                {compactRelativeTime(message.timestamp)}
              </Text>
            </View>
            {fromCoordinator ? (
              <EvaReply>
                <Markdown>{message.content}</Markdown>
              </EvaReply>
            ) : (
              <MessageContent bubble="tint">
                <Markdown>{message.content}</Markdown>
              </MessageContent>
            )}
          </View>
        );
      })}
    </View>
  );
}
