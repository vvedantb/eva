import type { HTMLMotionProps } from "motion/react";
import { tokenTransition } from "@vvedantb/ui";

export const sidebarRowPresence: Pick<
  HTMLMotionProps<"div">,
  "initial" | "animate" | "exit" | "transition"
> = {
  initial: { opacity: 0, height: 0, y: 8, overflow: "hidden" },
  animate: {
    opacity: 1,
    height: "auto",
    y: 0,
    transitionEnd: { overflow: "visible" },
  },
  exit: { opacity: 0, height: 0, overflow: "hidden" },
  transition: tokenTransition.base,
};
