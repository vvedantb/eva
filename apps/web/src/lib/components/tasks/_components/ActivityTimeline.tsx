import { ConversationEmptyState, ListEnter } from "@vvedantb/ui";
import type { FunctionReturnType } from "convex/server";
import type { api } from "@eva/backend";
import { buildTaskTimeline } from "@eva/shared/taskDetail";
import { CreatedTimelineItem } from "./CreatedTimelineItem";
import { TaskActivityItem } from "./TaskActivityItem";

type TaskActivity = FunctionReturnType<typeof api.taskActivity.listByTask>;
type Users = FunctionReturnType<typeof api.users.listAll>;
type User = NonNullable<Users>[number];

/** A task's history on one rail: when it was created, then its status and field changes. */
export function ActivityTimeline({
  createdAt,
  creatorUser,
  taskActivity,
  users,
}: {
  createdAt: number | undefined;
  creatorUser: User | undefined;
  taskActivity: TaskActivity | undefined;
  users: Users | undefined;
}) {
  const items = buildTaskTimeline({ createdAt, activity: taskActivity });

  return (
    <div className="flex flex-col gap-4 px-4 py-4 md:px-6">
      {items.length === 0 ? (
        <ConversationEmptyState title="No activity yet" />
      ) : (
        <ListEnter index={0} className="relative flex flex-col gap-4 pl-3.5">
          <div
            aria-hidden
            className="pointer-events-none absolute bottom-2 left-[22px] top-2 w-px -translate-x-1/2 bg-border"
          />
          {items.map((item) =>
            item.kind === "created" ? (
              <CreatedTimelineItem
                key="created"
                createdAt={item.timestamp}
                creatorUser={creatorUser}
              />
            ) : (
              <TaskActivityItem
                key={item.activity._id}
                event={item.activity}
                users={users}
              />
            ),
          )}
        </ListEnter>
      )}
    </div>
  );
}
