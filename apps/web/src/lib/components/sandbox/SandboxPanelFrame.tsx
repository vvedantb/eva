import type { ReactNode } from "react";
import { SidePanelTabs } from "@vvedantb/ui";

export function SandboxPanelFrame({
  collapsed,
  tabBar,
  children,
}: {
  collapsed: boolean;
  tabBar: ReactNode;
  children: ReactNode;
}) {
  return (
    <SidePanelTabs.Frame
      collapsed={collapsed}
      rail={tabBar}
    >
      {children}
    </SidePanelTabs.Frame>
  );
}
