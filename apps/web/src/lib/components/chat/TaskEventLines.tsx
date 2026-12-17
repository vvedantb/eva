import { RelativeDateTime } from "@vvedantb/ui";
import {
  describeTaskEvent,
  taskEventFoldLabel,
  type TaskEventRow,
} from "@eva/shared/taskEvents";
import { FoldedLines } from "./UpdateFold";

/**
 * The task field changes between two chat rows: one thin muted line, or for
 * two or more one "3 changes · View" line that shows each below it.
 */
export function TaskEventLines({ events }: { events: TaskEventRow[] }) {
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
  const { actor, action, from, to } = describeTaskEvent(event);
  return (
    <div className="flex w-full justify-center">
      <div className="flex min-w-0 max-w-full items-center gap-1.5 px-1.5 py-0.5 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {actor ? (
            <span data-pii className="font-medium text-foreground/80">
              {actor}{" "}
            </span>
          ) : null}
          {action}
          {from ? (
            <span className="text-foreground/80"> {from}</span>
          ) : null}
          {to ? (
            <span className="text-foreground/80"> → {to}</span>
          ) : null}
        </span>
        <span aria-hidden>·</span>
        <RelativeDateTime at={event.timestamp} className="shrink-0" />
      </div>
    </div>
  );
}
