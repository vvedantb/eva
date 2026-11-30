import { IconPin, IconPinFilled } from "@tabler/icons-react";
import { Button, shellDockTileProps } from "@vvedantb/ui";
import { useSidebarHoverPin } from "@/lib/hooks/useSidebarHoverPin";
import { useSidebar } from "@/lib/contexts/SidebarContext";

/**
 * Desktop pin toggle in the panel header. Pinned keeps the panel docked.
 * Unpinned shows the panel as an overlay on hover. Hidden below `md`, where
 * the sidebar is a drawer.
 */
export function SidebarPinButton() {
  const enabled = useSidebarHoverPin();
  const { collapsed, setCollapsed } = useSidebar();
  if (!enabled) return null;
  const pinned = !collapsed;
  const Icon = pinned ? IconPinFilled : IconPin;
  return (
    <Button
      {...shellDockTileProps}
      shape="rounded"
      size="icon-sm"
      variant="ghost"
      className="motion-press h-8 w-8 shrink-0 max-md:hidden hover:scale-[1.03] active:scale-[0.96]"
      onClick={() => setCollapsed(pinned)}
      aria-pressed={pinned}
      aria-label={pinned ? "Unpin sidebar" : "Pin sidebar"}
      title={pinned ? "Unpin sidebar" : "Pin sidebar"}
    >
      <Icon size={16} className="text-muted-foreground" />
    </Button>
  );
}
