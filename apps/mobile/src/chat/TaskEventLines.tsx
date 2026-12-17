import { EVA_THEME } from "@eva/shared/evaTheme";
import { describeTaskEvent, taskEventFoldLabel, type TaskEventRow } from "@eva/shared/taskEvents";
import { Text, View } from "react-native";
import { FoldedLines } from "@/chat/UpdateFold";
import { TimeAgo } from "@/ui/TimeAgo";
import { useScheme } from "@/ui/theme";

/**
 * The task field changes between two chat rows, as the web `TaskEventLines`:
 * one thin muted line, or for two or more one "3 changes · View" line that
 * shows each below it.
 */
export function TaskEventLines({ events }: { events: ReadonlyArray<TaskEventRow> }) {
  const [first, ...rest] = events;
  if (!first) return null;
  if (rest.length === 0) return <TaskEventLine event={first} />;
  return (
    <FoldedLines label={taskEventFoldLabel(events.length)}>
      {events.map((event) => (
        <TaskEventLine key={event._id} event={event} />
      ))}
    </FoldedLines>
  );
}

function TaskEventLine({ event }: { event: TaskEventRow }) {
  const theme = EVA_THEME[useScheme()];
  const { actor, action, from, to } = describeTaskEvent(event);
  const value = { color: theme.foreground };
  return (
    <View className="max-w-full flex-row items-center gap-1.5 self-center px-2 py-1">
      <Text numberOfLines={1} className="font-instrument-sans shrink text-xs" style={{ color: theme.mutedForeground }}>
        {actor ? (
          <Text className="font-instrument-sans-medium" style={value}>
            {actor}{" "}
          </Text>
        ) : null}
        {action}
        {from ? <Text style={value}> {from}</Text> : null}
        {to ? <Text style={value}> → {to}</Text> : null}
      </Text>
      <Text className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }}>
        ·
      </Text>
      <TimeAgo at={event.timestamp} className="font-instrument-sans text-xs" style={{ color: theme.mutedForeground }} />
    </View>
  );
}
