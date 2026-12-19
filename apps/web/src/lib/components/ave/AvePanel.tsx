import { lazy } from "react";
import { Link } from "@tanstack/react-router";
import { m } from "motion/react";
import { IconArrowsDiagonal, IconMinus } from "@tabler/icons-react";
import {
  cn,
  Tooltip,
  TooltipContent,
  TooltipTrigger,
  springTransition,
  useMediaQuery,
  ViewTransitionSuspense,
} from "@vvedantb/ui";
import { AveMark } from "@/lib/components/ave/AveMark";
import { AveNewChatButton } from "@/lib/components/ave/AveNewChatButton";
import { AVE_HEADER_BUTTON_CLASS } from "@/lib/components/ave/aveHeaderButtonClass";
import { PANEL_POSITION_STYLE } from "@/lib/components/ave/useAveLauncherPosition";

const AvePanelBody = lazy(() =>
  import("@/lib/components/ave/AvePanelBody").then((m) => ({
    default: m.AvePanelBody,
  })),
);

export function AvePanel({
  visible,
  onMinimize,
}: {
  visible: boolean;
  onMinimize: () => void;
}) {
  const isDesktop = useMediaQuery("(min-width: 768px)");

  return (
    <m.div
      role="dialog"
      aria-label="Manager Ave"
      aria-hidden={!visible}
      initial={{ opacity: 0, scale: 0.96, y: 8 }}
      animate={
        visible
          ? { opacity: 1, scale: 1, y: 0, visibility: "visible" }
          : {
              opacity: 0,
              scale: 0.96,
              y: 8,
              transitionEnd: { visibility: "hidden" },
            }
      }
      transition={springTransition}
      style={isDesktop ? PANEL_POSITION_STYLE : undefined}
      className={cn(
        "fixed z-50",
        "flex flex-col overflow-hidden",
        "rounded-surface bg-popover/95 text-popover-foreground smooth-shadow-ring-xl",
        visible ? "backdrop-blur-md" : null,
        isDesktop
          ? "origin-bottom-right"
          : "inset-x-2 top-[calc(var(--eva-mobile-header-height)+0.5rem)] bottom-[calc(0.5rem+env(safe-area-inset-bottom))] origin-top",
        visible ? null : "pointer-events-none",
      )}
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-3 py-2">
        <AveMark size={20} className="shrink-0" />
        <span className="flex-1 truncate text-sm font-medium">
          Manager Ave
        </span>
        <AveNewChatButton />
        <Tooltip>
          <TooltipTrigger asChild>
            <Link
              to="/ave"
              onClick={onMinimize}
              aria-label="Open Manager Ave full screen"
              className={AVE_HEADER_BUTTON_CLASS}
            >
              <IconArrowsDiagonal size={16} />
            </Link>
          </TooltipTrigger>
          <TooltipContent side="bottom">Open full screen</TooltipContent>
        </Tooltip>
        <Tooltip>
          <TooltipTrigger asChild>
            <button
              type="button"
              onClick={onMinimize}
              aria-label="Minimize Manager Ave"
              className={AVE_HEADER_BUTTON_CLASS}
            >
              <IconMinus size={16} />
            </button>
          </TooltipTrigger>
          <TooltipContent side="bottom">Minimize</TooltipContent>
        </Tooltip>
      </div>
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <ViewTransitionSuspense
          fallback={
            <div
              className="flex min-h-0 flex-1"
              aria-busy="true"
              aria-label="Opening Manager Ave"
            />
          }
        >
          <AvePanelBody visible={visible} />
        </ViewTransitionSuspense>
      </div>
    </m.div>
  );
}
