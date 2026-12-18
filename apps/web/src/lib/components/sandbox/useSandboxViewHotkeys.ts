import { useRef } from "react";
import { useShortcut } from "@/lib/hotkeys/useShortcut";

export function useSandboxViewHotkeys({
  activeTab,
  onTabChange,
  showBrowserTab,
  enabled = true,
}: {
  activeTab: string;
  onTabChange: (tab: string) => void;
  showBrowserTab: boolean;
  enabled?: boolean;
}) {
  const tabBeforeBrowserRef = useRef("preview");

  useShortcut(
    "toggleBrowserTab",
    (e) => {
      e.preventDefault();
      if (activeTab === "browser") {
        onTabChange(tabBeforeBrowserRef.current);
        return;
      }
      tabBeforeBrowserRef.current = activeTab;
      onTabChange("browser");
    },
    { enabled: enabled && showBrowserTab },
  );
}
