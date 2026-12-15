import { api, type Id } from "@eva/backend";
import { EVA_THEME } from "@eva/shared/evaTheme";
import {
  buildTaskTimeline,
  describeTaskActivity,
  getUserDisplayName,
  type TaskTimelineItem,
} from "@eva/shared/taskDetail";
import { withAlpha } from "@vvedantb/native-ui/theme";
import { useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { Text, View, type TextStyle } from "react-native";
import { TimeAgo } from "@/ui/TimeAgo";
import { InitialsAvatar } from "@/ui/InitialsAvatar";
import { useScheme } from "@/ui/theme";

type User = FunctionReturnType<typeof api.users.listAll>[number];

const META = { fontSize: 12, lineHeight: 16 };

/**
 * The web task Activity (`ActivityTimeline`) in one column, oldest first: who
 * created the task, then each field change and PR event, on one rail. The
 * order and wording come from `@eva/shared/taskDetail`, as on the web.
 * Discussion lives in the task chat.
 */
export function TaskActivity({
  taskId,
  createdAt,
  creator,
  users,
}: {
  taskId: Id<"agentTasks">;
  createdAt: number;
  creator: User | undefined;
  users: User[] | undefined;
}) {
  const activity = useQuery(api.taskActivity.listByTask, { taskId });
  const items = buildTaskTimeline({ createdAt, activity });
  return (
    <View className="gap-1 pl-3.5">
      {items.map((item) => (
        <RailRow
          key={item.kind === "taskActivity" ? item.activity._id : "created"}
          item={item}
          creator={creator}
          users={users}
        />
      ))}
    </View>
  );
}

function RailRow({
  item,
  creator,
  users,
}: {
  item: TaskTimelineItem;
  creator: User | undefined;
  users: User[] | undefined;
}) {
  const theme = EVA_THEME[useScheme()];
  const muted = theme.mutedForeground;
  const strong: TextStyle = { color: theme.foreground, fontWeight: "500" };
  const value: TextStyle = {
    color: withAlpha(theme.foreground, 0.8),
    fontWeight: "500",
  };
  const dot = (
    <View
      className="size-1.5 rounded-full"
      style={{ backgroundColor: theme.border }}
    />
  );

  let avatar = dot;
  let sentence;
  if (item.kind === "created") {
    if (creator) avatar = <InitialsAvatar user={creator} size={16} />;
    sentence = (
      <>
        <Text style={strong}>
          {creator ? getUserDisplayName(creator) : "Someone"}
        </Text>
        {" created the quick task"}
      </>
    );
  } else {
    const description = describeTaskActivity(item.activity, users);
    if (description.kind === "pr") {
      sentence = (
        <>
          <Text style={strong}>GitHub</Text>
          {description.merged
            ? " merged the PR — task moved to "
            : " closed the PR — task moved to "}
          <Text style={value}>{description.movedTo}</Text>
        </>
      );
    } else {
      if (description.actor)
        avatar = <InitialsAvatar user={description.actor} size={16} />;
      sentence = (
        <>
          <Text style={strong}>{description.actorName}</Text>
          {" changed "}
          <Text style={{ fontWeight: "500" }}>{description.fieldLabel}</Text>
          {description.values ? (
            <>
              {" from "}
              <Text style={value}>{description.values.from}</Text>
              {" → "}
              <Text style={value}>{description.values.to}</Text>
            </>
          ) : null}
        </>
      );
    }
  }
  return (
    <View className="min-h-7 flex-row items-center gap-2">
      <View className="size-4 items-center justify-center">{avatar}</View>
      <Text
        className="font-instrument-sans min-w-0 flex-1"
        style={{ ...META, color: muted }}
      >
        {sentence}
        <Text style={{ color: withAlpha(muted, 0.7) }}>{" · "}</Text>
        <TimeAgo at={item.timestamp} style={{ color: withAlpha(muted, 0.7) }} />
      </Text>
    </View>
  );
}
