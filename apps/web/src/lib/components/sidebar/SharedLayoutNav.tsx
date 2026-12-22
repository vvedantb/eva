import { cn } from "@vvedantb/ui";
import { m } from "motion/react";
import { SESSIONS_ROW_X } from "@/lib/components/sidebar/_utils/sessionsSidebarLayout";
import {
  createContext,
  use,
  useState,
  type ComponentPropsWithRef,
  type ReactNode,
} from "react";

const sidebarSharedLayoutTransition = {
  type: "tween" as const,
  duration: 0.08,
  ease: "easeOut" as const,
};

interface SharedLayoutNavContextValue {
  layoutId: string;
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
}

const SharedLayoutNavContext =
  createContext<SharedLayoutNavContextValue | null>(null);

function useSharedLayoutNav() {
  const context = use(SharedLayoutNavContext);
  if (!context) {
    throw new Error(
      "SharedLayoutNavSurface must be used within SharedLayoutNav",
    );
  }
  return context;
}

const sidebarNavPillClass =
  "pointer-events-none absolute inset-0 rounded-menu-item bg-sidebar-accent";

export function SharedLayoutNav({
  layoutId,
  children,
  className,
}: {
  layoutId: string;
  children: ReactNode;
  className?: string;
}) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);

  return (
    <SharedLayoutNavContext value={{ layoutId, hoveredId, setHoveredId }}>
      <div className={className} onMouseLeave={() => setHoveredId(null)}>
        {children}
      </div>
    </SharedLayoutNavContext>
  );
}

export function SharedLayoutNavSurface({
  itemId,
  isActive,
  children,
  className,
  ...rest
}: ComponentPropsWithRef<"div"> & {
  itemId: string;
  isActive: boolean;
}) {
  const { layoutId, hoveredId, setHoveredId } = useSharedLayoutNav();
  const showStaticActive = hoveredId === null && isActive;
  const showSlidingPill = hoveredId === itemId;

  return (
    <div
      {...rest}
      className={cn("relative", className)}
      onMouseEnter={() => setHoveredId(itemId)}
    >
      {showStaticActive ? <div className={sidebarNavPillClass} /> : null}
      {showSlidingPill ? (
        <m.div
          layoutId={layoutId}
          transition={sidebarSharedLayoutTransition}
          className={sidebarNavPillClass}
        />
      ) : null}
      <div className="relative z-10">{children}</div>
    </div>
  );
}

export function sidebarNavLinkClass(isActive: boolean): string {
  return cn(
    "group motion-press active:scale-[0.99] flex w-full items-center gap-2 rounded-menu-item py-1.5 text-2sm leading-[18px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring/35",
    SESSIONS_ROW_X,
    isActive
      ? "font-medium text-sidebar-primary"
      : "text-sidebar-foreground/80 hover:text-sidebar-foreground",
  );
}

export const sidebarSectionLabelClass =
  "px-4 py-1 text-2xs font-medium text-muted-foreground/55";

export function sidebarNavLinkClassCompact(isActive: boolean): string {
  return cn(
    "group motion-press active:scale-[0.99] flex w-full items-center gap-2.5 rounded-menu-item px-4 py-1.5 text-2sm leading-[18px] focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-sidebar-ring/35",
    isActive
      ? "font-medium text-sidebar-primary"
      : "text-sidebar-foreground/80 hover:text-sidebar-foreground",
  );
}
