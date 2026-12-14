import { lazy, Suspense } from "react";
import { m } from "motion/react";
import { tokenTransition, Spinner } from "@vvedantb/ui";
import { type SidebarPanelFlags } from "@/lib/components/sidebar/sidebarPanelState";

const SettingsPanel = lazy(() =>
  import("@/lib/components/sidebar/SettingsPanel").then((mod) => ({
    default: mod.SettingsPanel,
  })),
);
const RailSectionSidebar = lazy(() =>
  import("@/lib/components/sidebar/RailSectionSidebar").then((mod) => ({
    default: mod.RailSectionSidebar,
  })),
);
const GlobalSessionsSidebar = lazy(() =>
  import("@/lib/components/sidebar/GlobalSessionsSidebar").then((mod) => ({
    default: mod.GlobalSessionsSidebar,
  })),
);
const GlobalProjectsSidebar = lazy(() =>
  import("@/lib/components/sidebar/GlobalProjectsSidebar").then((mod) => ({
    default: mod.GlobalProjectsSidebar,
  })),
);
const HomeSidebar = lazy(() =>
  import("@/lib/components/sidebar/HomeSidebar").then((mod) => ({
    default: mod.HomeSidebar,
  })),
);
const GlobalAutomationsSidebar = lazy(() =>
  import("@/lib/components/sidebar/GlobalAutomationsSidebar").then((mod) => ({
    default: mod.GlobalAutomationsSidebar,
  })),
);

const sidebarPanelFallback = (
  <div className="flex items-center justify-center py-8">
    <Spinner size="sm" />
  </div>
);

interface SidebarPanelBodyProps {
  panelKey: string;
  flags: SidebarPanelFlags;
  pathname: string;
  onNavigate: () => void;
}

/** Animated, lazily loaded nav list for the active sidebar panel. */
export function SidebarPanelBody({
  panelKey,
  flags,
  pathname,
  onNavigate,
}: SidebarPanelBodyProps) {
  return (
    <m.div
      key={`${panelKey}-nav`}
      initial={{ opacity: 0, x: -10 }}
      animate={{ opacity: 1, x: 0 }}
      transition={tokenTransition.base}
    >
      <Suspense fallback={sidebarPanelFallback}>
        {flags.railSection !== null ? (
          <RailSectionSidebar
            section={flags.railSection}
            pathname={pathname}
            onNavigate={onNavigate}
          />
        ) : flags.showGlobalSessionsPanel ? (
          <GlobalSessionsSidebar pathname={pathname} onNavigate={onNavigate} />
        ) : flags.showGlobalProjectsPanel ? (
          <GlobalProjectsSidebar pathname={pathname} onNavigate={onNavigate} />
        ) : flags.showGlobalAutomationsPanel ? (
          <GlobalAutomationsSidebar
            pathname={pathname}
            onNavigate={onNavigate}
          />
        ) : flags.showHomePanel ? (
          <HomeSidebar pathname={pathname} onNavigate={onNavigate} />
        ) : flags.showSettingsPanel ? (
          <SettingsPanel pathname={pathname} onNavigate={onNavigate} />
        ) : null}
      </Suspense>
    </m.div>
  );
}
