import { AnimatePresence, m } from "motion/react";
import { Badge, motionEase } from "@vvedantb/ui";
import {
  IconCircle,
  IconClock,
  IconEye,
  IconCircleCheck,
  IconPencil,
} from "@tabler/icons-react";
import { DISPLAY_STATUS_LABELS, type DisplayStatus } from "@eva/shared";

export { TASK_STATUSES, type DisplayStatus, type TaskStatus } from "@eva/shared";

interface TaskStatusBadgeProps {
  status: DisplayStatus;
}

export const statusConfig: Record<
  DisplayStatus,
  {
    bg: string;
    cardBg: string;
    bar: string;
    text: string;
    label: string;
    icon: typeof IconCircle;
  }
> = {
  draft: {
    bg: "bg-secondary",
    cardBg: "bg-secondary/40",
    bar: "bg-muted-foreground/50",
    text: "text-muted-foreground",
    label: DISPLAY_STATUS_LABELS.draft,
    icon: IconPencil,
  },
  todo: {
    bg: "bg-secondary",
    cardBg: "bg-secondary/40",
    bar: "bg-foreground/50",
    text: "text-muted-foreground",
    label: DISPLAY_STATUS_LABELS.todo,
    icon: IconCircle,
  },
  in_progress: {
    bg: "bg-status-progress-bg",
    cardBg: "bg-status-progress-subtle/40",
    bar: "bg-status-progress-bar",
    text: "text-status-progress",
    label: DISPLAY_STATUS_LABELS.in_progress,
    icon: IconClock,
  },
  in_review: {
    bg: "bg-status-code-review-bg",
    cardBg: "bg-status-code-review-subtle/40",
    bar: "bg-status-code-review-bar",
    text: "text-status-code-review",
    label: DISPLAY_STATUS_LABELS.in_review,
    icon: IconEye,
  },
  done: {
    bg: "bg-status-done-bg",
    cardBg: "bg-status-done-subtle/40",
    bar: "bg-status-done-bar",
    text: "text-status-done",
    label: DISPLAY_STATUS_LABELS.done,
    icon: IconCircleCheck,
  },
};

export function TaskStatusBadge({ status }: TaskStatusBadgeProps) {
  const config = statusConfig[status];
  const Icon = config.icon;

  return (
    <AnimatePresence mode="wait" initial={false}>
      <m.span
        key={status}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.075, ease: motionEase }}
        className="inline-flex"
      >
        <Badge className={`${config.text} ${config.bg} border-transparent`}>
          <Icon size={14} className={`mr-1 ${config.text}`} />
          {config.label}
        </Badge>
      </m.span>
    </AnimatePresence>
  );
}
