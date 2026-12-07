import { api } from "@eva/backend";
import {
  coordinatorExchangeTaskLabel,
  coordinatorLineShowsEva,
  coordinatorMessageSender,
} from "@eva/shared/coordinatorExchange";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { MessageContent } from "@vvedantb/native-ui/ai";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { IconMessages } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { EvaReply } from "@/chat/TeammateTurn";
import { EvaMark } from "@/ui/EvaMark";
import { useScheme } from "@/ui/theme";

/**
 * Every message between a project's coordinator and one task, read-only, as
 * the web `CoordinatorExchangeView`. Pushed from a "Message from" line. The
 * coordinator's messages sit on Eva's side, the task's on the other.
 */
export default function CoordinatorExchangeScreen() {
  const { target, taskId } = useLocalSearchParams<{ target: string; taskId: string }>();
  const theme = EVA_THEME[useScheme()];
  const exchange = useQuery(api.projects.coordinatorExchange, { taskId });
  const header = (
    <RouterStackPageHeader
      title={exchange ? coordinatorExchangeTaskLabel(exchange.task) : "Messages"}
      fallbackHref={{ pathname: "/chat/[target]", params: { target } }}
    />
  );
  if (exchange === undefined) {
    return (
      <View className="flex-1">
        {header}
        <CenteredSpinner label="Loading messages" />
      </View>
    );
  }
  if (exchange === null || exchange.messages.length === 0) {
    return (
      <View className="flex-1">
        {header}
        <EmptyState icon={IconMessages} title="No messages yet." />
      </View>
    );
  }
  return (
    <View className="flex-1">
      {header}
      <ScrollView className="flex-1" contentContainerClassName="gap-3 px-4 py-3">
        {exchange.messages.map((message) => {
          const fromCoordinator = coordinatorLineShowsEva(message.direction);
          return (
            <View key={message._id} className={fromCoordinator ? "gap-1 self-start" : "gap-1 self-end"} style={{ maxWidth: "95%" }}>
              <View className={fromCoordinator ? "flex-row items-center gap-1.5" : "flex-row items-center gap-1.5 self-end"}>
                {fromCoordinator ? <EvaMark size={14} /> : null}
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
      </ScrollView>
    </View>
  );
}
