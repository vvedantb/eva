import { api } from "@eva/backend";
import {
  coordinatorLineShowsEva,
  coordinatorMessageSender,
  type CoordinatorLink,
} from "@eva/shared/coordinatorExchange";
import { EVA_THEME } from "@eva/shared/evaTheme";
import { useQuery } from "convex/react";
import { Pressable, Text } from "react-native";
import { EvaMark } from "@/ui/EvaMark";
import { useScheme } from "@/ui/theme";

/**
 * The centered "Message from …" line under a message between a project's
 * coordinator and one task, as the web `CoordinatorMessageLine`. A tap opens
 * their whole exchange, read-only.
 */
export function CoordinatorMessageLine({ link, onPress }: { link: CoordinatorLink; onPress: () => void }) {
  const theme = EVA_THEME[useScheme()];
  const task = useQuery(
    api.projects.coordinatorExchangeTask,
    link.direction === "to_coordinator" ? { taskId: link.taskId } : "skip",
  );
  const sender = coordinatorMessageSender(link.direction, task);
  if (sender === undefined) return null;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      hitSlop={8}
      className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1"
    >
      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
        Message from
      </Text>
      {coordinatorLineShowsEva(link.direction) ? <EvaMark size={14} /> : null}
      <Text
        numberOfLines={1}
        className="font-instrument-sans-medium shrink text-xs"
        style={{ color: theme.mutedForeground }}
      >
        {sender}
      </Text>
    </Pressable>
  );
}
