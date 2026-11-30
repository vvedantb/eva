import { Sidebar, shellDockTileProps } from "@vvedantb/ui";

/**
 * Desktop pin toggle in the panel header. Pinned keeps the panel docked.
 * Unpinned shows the panel as an overlay on hover. The package button hides
 * below `md`, where the sidebar is a drawer.
 */
export function SidebarPinButton() {
  return (
    <Sidebar.PinButton
      {...shellDockTileProps}
      className="motion-press hover:scale-[1.03] active:scale-[0.96]"
    />
  );
}
