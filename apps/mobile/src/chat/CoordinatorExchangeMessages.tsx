import { api } from "@eva/backend";
import { coordinatorExchangeSender } from "@eva/shared/coordinatorExchange";
import { CenteredSpinner, EmptyState } from "@vvedantb/native-ui/primitives";
import { IconMessages } from "@tabler/icons-react-native";
import { useQuery } from "convex/react";
import { View } from "react-native";
import { ViewedMessage } from "@/chat/TeammateTurn";

export function CoordinatorExchangeMessages({ sessionId }: { sessionId: string }) {
  const exchange = useQuery(api.projects.coordinatorExchange, { sessionId });
  if (exchange === undefined) return <CenteredSpinner label="Loading messages" />;
  if (exchange === null || exchange.messages.length === 0) {
    return <EmptyState icon={IconMessages} title="No messages yet." />;
  }
  return (
    <View className="gap-3">
      {exchange.messages.map((message) => (
        <ViewedMessage key={message._id} sender={coordinatorExchangeSender(message.direction, exchange.task)} at={message.timestamp} content={message.content} />
      ))}
    </View>
  );
}
