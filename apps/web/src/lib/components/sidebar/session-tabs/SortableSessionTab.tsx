import { cn } from "@vvedantb/ui";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  SessionChromeTab,
  type SessionChromeTabProps,
} from "@/lib/components/sidebar/session-tabs/SessionChromeTab";

export function SortableSessionTab(props: SessionChromeTabProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: props.session._id });

  return (
    <div
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex min-w-0 flex-1 touch-none",
        isDragging && "z-20 opacity-70",
      )}
      {...listeners}
      {...attributes}
    >
      <SessionChromeTab {...props} />
    </div>
  );
}
