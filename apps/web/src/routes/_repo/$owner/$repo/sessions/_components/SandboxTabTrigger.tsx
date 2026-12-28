import type { ComponentType } from "react";
import { SidePanelTabs, type SidePanelTabLayout } from "@vvedantb/ui";
import { preloadSandboxTab } from "@/lib/components/sandbox/lazySandboxPanes";

type SandboxTabIndicator = "activity" | "content";

type TabIconComponent = ComponentType<{ className?: string }>;

interface SandboxTabIcon {
  Icon: TabIconComponent;
  ActiveIcon?: TabIconComponent;
}

export interface SandboxTabDescriptor {
  value: string;
  label: string;
  icon: SandboxTabIcon;
  indicator?: SandboxTabIndicator;
  indicatorLabel?: string;
  count?: number;
}

const TAB_HOVER_CLASS = "data-[state=inactive]:hover:bg-secondary";

interface SandboxTabTriggerProps {
  tab: SandboxTabDescriptor;
  layout?: SidePanelTabLayout;
  onPreload?: () => void;
  onReselect?: () => void;
  reselectHint?: string;
}

export function SandboxTabTrigger({
  tab,
  layout = "icon",
  onPreload,
  onReselect,
  reselectHint,
}: SandboxTabTriggerProps) {
  const { Icon, ActiveIcon } = tab.icon;
  const preload = () => {
    preloadSandboxTab(tab.value);
    onPreload?.();
  };
  return (
    <span className="contents" onPointerEnter={preload} onFocus={preload}>
      <SidePanelTabs.Tab
        value={tab.value}
        label={tab.label}
        icon={<Icon />}
        activeIcon={ActiveIcon ? <ActiveIcon /> : undefined}
        layout={layout}
        count={tab.count}
        indicator={tab.indicator}
        indicatorLabel={tab.indicatorLabel}
        onReselect={onReselect}
        reselectHint={reselectHint}
        className={TAB_HOVER_CLASS}
      />
    </span>
  );
}
