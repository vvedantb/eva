import type { ReactNode } from "react";
import type { LedgerEvent } from "@eva/shared/projectLedger";
import dayjs from "@eva/shared/dates";
import {
  IconCheck,
  IconChevronRight,
  IconCircle,
  IconCircleFilled,
  IconClock,
} from "@tabler/icons-react";
import { Markdown } from "@vvedantb/ui";
import type { ProjectTaskListRow } from "../useProjectStatus";
import { LedgerRow } from "./LedgerRow";
import { LedgerTaskRow } from "./LedgerTaskRow";

type Event = LedgerEvent<ProjectTaskListRow>;

function eventMark(event: Event): ReactNode {
  if (event.kind === "launched") {
    return <IconCheck size={12} className="text-status-done" aria-hidden />;
  }
  if (event.kind === "estimate") {
    return <IconClock size={12} className="text-muted-foreground" aria-hidden />;
  }
  return event.logKind === "decision" || event.logKind === "question" ? (
    <IconCircle size={10} stroke={3} className="text-foreground" aria-hidden />
  ) : (
    <IconCircleFilled size={6} className="text-muted-foreground" aria-hidden />
  );
}

export function LedgerFold({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <details className="group/fold">
      <summary className="flex w-fit max-w-full cursor-pointer list-none items-start gap-1 text-2sm leading-5 text-foreground">
        <span className="min-w-0 text-pretty">{title}</span>
        <IconChevronRight
          size={14}
          aria-hidden
          className="mt-[3px] shrink-0 text-muted-foreground transition-transform group-open/fold:rotate-90"
        />
      </summary>
      <div className="pt-1">{children}</div>
    </details>
  );
}

export function LedgerEventRow({
  event,
  onOpenTask,
}: {
  event: Event;
  onOpenTask: (numId: number) => void;
}) {
  const detail =
    event.kind === "launched" ? (
      event.tasks.map((task) => (
        <LedgerTaskRow key={task._id} task={task} onOpenTask={onOpenTask} />
      ))
    ) : event.body ? (
      <Markdown className="text-xs text-muted-foreground">{event.body}</Markdown>
    ) : null;
  return (
    <LedgerRow time={dayjs(event.at).format("HH:mm")} mark={eventMark(event)}>
      {detail ? (
        <LedgerFold title={event.title}>{detail}</LedgerFold>
      ) : (
        <p className="text-pretty text-2sm leading-5 text-foreground">
          {event.title}
        </p>
      )}
    </LedgerRow>
  );
}
