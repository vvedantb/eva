import { Sidebar, shellDockTileProps } from "@vvedantb/ui";

export function SidebarPinButton() {
  return (
    <Sidebar.PinButton
      {...shellDockTileProps}
      className="motion-press hover:scale-[1.03] active:scale-[0.96]"
    />
  );
}
