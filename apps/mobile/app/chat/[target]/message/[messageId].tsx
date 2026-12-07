import { api } from "@eva/backend";
import { systemMessageLabel } from "@eva/shared";
import { compactRelativeTime } from "@eva/shared/dates";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { RouterStackPageHeader } from "@vvedantb/native-ui/expo-router";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { IconMessages } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { useLocalSearchParams } from "expo-router";
import { ScrollView, Text, View } from "react-native";
import { useScheme } from "@/ui/theme";

/**
 * One message no person typed (an MCP send, an automation, a PR-watch
 * wake-up), read-only, as the web `SystemMessageView`. Pushed from its
 * "View message" line.
 */
export default function SystemMessageScreen() {
  const { target, messageId } = useLocalSearchParams<{ target: string; messageId: string }>();
  const theme = EVA_THEME[useScheme()];
  const message = useQuery(api.messages.systemMessageById, { messageId });
  const header = (
    <RouterStackPageHeader
      title={message ? systemMessageLabel(message) : "Message"}
      fallbackHref={{ pathname: "/chat/[target]", params: { target } }}
    />
  );
  if (message === undefined) {
    return (
      <View className="flex-1">
        {header}
        <CenteredSpinner label="Loading message" />
      </View>
    );
  }
  if (message === null) {
    return (
      <View className="flex-1">
        {header}
        <EmptyState icon={IconMessages} title="This message is gone." />
      </View>
    );
  }
  return (
    <View className="flex-1">
      {header}
      <ScrollView className="flex-1" contentContainerClassName="gap-2 px-4 py-3">
        <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
          {compactRelativeTime(message.timestamp)}
        </Text>
        <Markdown>{message.content}</Markdown>
      </ScrollView>
    </View>
  );
}
