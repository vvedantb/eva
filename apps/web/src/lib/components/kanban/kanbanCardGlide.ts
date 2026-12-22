import type { HTMLMotionProps } from "motion/react";
import { tokenTransition } from "@vvedantb/ui";

export function kanbanCardGlide(
  id: string | null,
): Pick<HTMLMotionProps<"div">, "layout" | "layoutId" | "transition"> {
  if (id === null) return {};
  return {
    layout: "position",
    layoutId: `kanban-card-${id}`,
    transition: { layout: tokenTransition.slow },
  };
}
