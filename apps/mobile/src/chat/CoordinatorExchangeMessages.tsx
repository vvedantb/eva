import { api } from "@eva/backend";
import { coordinatorExchangeSender } from "@eva/shared/coordinatorExchange";
import { Markdown } from "@vvedantb/native-ui/markdown";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { IconMessages } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { View } from "react-native";
import { renderChatLink } from "@/chat/DocLinkText";
import { ViewedMessage } from "@/chat/TeammateTurn";

/**
 * Every message between a project's coordinator and one task, read-only, as
 * the web `CoordinatorExchangeMessages`: each on the left under its sender
 * (Eva or the task). Shown in the "View conversation" sheet of a
 * conversation line.
 */
export function CoordinatorExchangeMessages({ taskId }: { taskId: string }) {
  const exchange = useQuery(api.projects.coordinatorExchange, { taskId });
  if (exchange === undefined) return <CenteredSpinner label="Loading messages" />;
  if (exchange === null || exchange.messages.length === 0) {
    return <EmptyState icon={IconMessages} title="No messages yet." />;
  }
  return (
    <View className="gap-3">
      {exchange.messages.map((message) => (
        <ViewedMessage key={message._id} sender={coordinatorExchangeSender(message.direction, exchange.task)} at={message.timestamp}>
          <Markdown renderLink={renderChatLink}>{message.content}</Markdown>
        </ViewedMessage>
      ))}
    </View>
  );
}
