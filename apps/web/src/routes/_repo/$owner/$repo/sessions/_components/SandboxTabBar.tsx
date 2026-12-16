import { useConvex } from "convex/react";
import { api, type Doc, type Id } from "@eva/backend";
import { preconnect } from "@/lib/utils/previewConnection";
import { startPreviewOpen } from "@/lib/utils/previewTiming";
import { useSimpleViewPart } from "@eva/shared/experimentalFlags";
import {
  IconWorld,
  IconWorldFilled,
  IconBrowser,
  IconGitPullRequest,
} from "@tabler/icons-react";
import { isAgentBrowsingActive } from "@eva/shared";
import { useCycleSandboxTabHotkey } from "@/lib/components/sandbox/useCycleSandboxTabHotkey";
import { useSandboxViewHotkeys } from "@/lib/components/sandbox/useSandboxViewHotkeys";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { useShortcutBinding } from "@/lib/hotkeys/useShortcut";
import { slugifyAppTabName } from "@eva/shared/appTabSlug";
import type { SandboxTab } from "@/lib/search-params";
import type { SandboxFileListApi } from "@/lib/components/sandbox/useSandboxFileList";
import type { ConsoleDockApi } from "@/lib/components/sandbox/useConsoleDock";
import type { TerminalPanelApi } from "@/lib/components/sandbox/SandboxWorkspace";
import { SandboxQuickOpenDialogs } from "@/lib/components/sandbox/SandboxQuickOpenDialogs";
import {
  buildSandboxPaletteCommands,
  type SandboxCommandTab,
} from "@/lib/components/sandbox/sandboxPaletteCommands";
import { useIsHiddenSandboxTab } from "@/lib/hooks/simpleViewHidden";
import { useSandboxRailLabels } from "@/lib/components/sandbox/useSandboxRailLabels";
import {
  cn,
  ListEnter,
  SidePanelTabs,
  useMediaQuery,
  type SidePanelTabLayout,
} from "@vvedantb/ui";
import {
  SandboxTabTrigger,
  type SandboxTabDescriptor,
} from "./SandboxTabTrigger";
import { buildSandboxTabDescriptors } from "./sandboxTabDescriptors";
import { SandboxTabBarTools } from "./SandboxTabBarTools";

const MAX_LABELLED_TABS = 6;

const allTabs: ReadonlyArray<SandboxCommandTab> = [
  {
    value: "preview",
    label: "Preview",
    icon: IconWorld,
    activeIcon: IconWorldFilled,
  },
  { value: "browser", label: "Browser", icon: IconBrowser },
  { value: "review", label: "Review", icon: IconGitPullRequest },
];

const lastWarm = new Map<string, number>();

interface SandboxTabBarProps {
  previewTarget?: { sandboxId: string; repoId: Id<"githubRepos"> };
  activeTab: string;
  onTabChange: (tab: string) => void;
  onNewPreview?: () => void;
  newPreviewDisabled?: boolean;
  showPrdTab?: boolean;
  hasPrdContent?: boolean;
  showDesignsTab?: boolean;
  hasDesignsContent?: boolean;
  showArtifactsTab?: boolean;
  artifactCount?: number;
  showDocumentsTab?: boolean;
  documentCount?: number;
  showFilesTab?: boolean;
  showAgentsTab?: boolean;
  hasRunningAgents?: boolean;
  enabledTabs?: ReadonlyArray<SandboxTab>;
  customTabs?: ReadonlyArray<Doc<"appTabs">>;
  leadingTabs?: ReadonlyArray<SandboxTabDescriptor>;
  trailingTabs?: ReadonlyArray<SandboxTabDescriptor>;
  agentBrowsingAt?: number;
  hotkeysEnabled?: boolean;
  className?: string;
  fileList: SandboxFileListApi;
  consoleDock: ConsoleDockApi;
  terminalPanel: TerminalPanelApi;
  collapsed?: boolean;
  onToggle?: () => void;
}

export function SandboxTabBar({
  previewTarget,
  activeTab,
  onTabChange,
  onNewPreview,
  newPreviewDisabled = false,
  showPrdTab = false,
  hasPrdContent = false,
  showDesignsTab = false,
  hasDesignsContent = false,
  showArtifactsTab = true,
  artifactCount,
  showDocumentsTab = true,
  documentCount,
  showFilesTab = false,
  showAgentsTab = false,
  hasRunningAgents = false,
  enabledTabs,
  customTabs,
  leadingTabs = [],
  trailingTabs = [],
  agentBrowsingAt,
  hotkeysEnabled = true,
  className,
  fileList,
  consoleDock,
  terminalPanel,
  collapsed = false,
  onToggle,
}: SandboxTabBarProps) {
  const simpleSandboxTabs = useSimpleViewPart("sandboxTabs");
  const isHiddenTab = useIsHiddenSandboxTab();
  const isMobile = useMediaQuery("(max-width: 767px)");
  const { showLabels, setShowLabels } = useSandboxRailLabels();
  const tabs = enabledTabs
    ? allTabs.filter((tab) => enabledTabs.includes(tab.value))
    : allTabs.filter((tab) => tab.value !== "browser");
  const showDesktopItem =
    !isHiddenTab("computer") &&
    (!enabledTabs || enabledTabs.includes("computer"));
  const showEditorItem =
    !isHiddenTab("editor") && (!enabledTabs || enabledTabs.includes("editor"));
  const resolvedTab = isHiddenTab(activeTab) ? "preview" : activeTab;

  const showFiles = showFilesTab && !isHiddenTab("files");
  const showAgents = showAgentsTab && !simpleSandboxTabs;
  const visibleCustomTabs = simpleSandboxTabs ? [] : (customTabs ?? []);
  const customTabSlugs = visibleCustomTabs.map((tab) =>
    slugifyAppTabName(tab.name),
  );

  const tabDescriptors = [
    ...leadingTabs,
    ...buildSandboxTabDescriptors({
      baseTabs: tabs,
      showBrowserActivity: isAgentBrowsingActive(agentBrowsingAt),
      showEditorTab: showEditorItem,
      showComputerTab: showDesktopItem,
      showFilesTab: showFiles,
      showAgentsTab: showAgents,
      hasRunningAgents,
      showPrdTab,
      hasPrdContent,
      showDesignsTab,
      hasDesignsContent,
      showArtifactsTab,
      artifactCount,
      showDocumentsTab,
      documentCount,
      customTabs: visibleCustomTabs,
    }),
    ...trailingTabs,
  ];
  const iconOnly = !isMobile && !showLabels;
  const collapseLabels = isMobile && tabDescriptors.length > MAX_LABELLED_TABS;

  const tabLayout = (value: string): SidePanelTabLayout => {
    if (!isMobile) return iconOnly ? "icon" : "stacked";
    return collapseLabels && value !== resolvedTab ? "icon" : "row";
  };

  const hotkeyLabel = formatForDisplay(
    useShortcutBinding("toggleSandboxPanel"),
  );
  const onActiveTabClick = isMobile ? undefined : onToggle;
  const activeTabHint = onActiveTabClick
    ? `${collapsed ? "Show" : "Hide"} panel (${hotkeyLabel})`
    : undefined;

  const expandIfCollapsed = () => {
    if (collapsed && onToggle) onToggle();
  };

  const convex = useConvex();
  const warmPreview = () => {
    if (!previewTarget || (activeTab === "preview" && !collapsed)) return;
    const { sandboxId } = previewTarget;
    const now = Date.now();
    if (now - (lastWarm.get(sandboxId) ?? 0) < 15_000) return;
    for (const [key, at] of lastWarm)
      if (now - at >= 15_000) lastWarm.delete(key);
    lastWarm.set(sandboxId, now);
    void convex
      .query(api.sandboxWake.iframeAccess, previewTarget)
      .then(({ origin }) => {
        if (origin) preconnect(origin);
      })
      .catch(() => lastWarm.delete(sandboxId));
  };
  const handleTabChange = (tab: string) => {
    if (tab === "preview" && previewTarget) {
      startPreviewOpen(previewTarget.sandboxId);
    }
    onTabChange(tab);
    expandIfCollapsed();
  };

  const handleNewPreview = onNewPreview
    ? () => {
        onNewPreview();
        expandIfCollapsed();
      }
    : undefined;

  useCycleSandboxTabHotkey({
    activeTab: resolvedTab,
    onTabChange: handleTabChange,
    enabledTabs,
    showPrdTab,
    showDesignsTab,
    showArtifactsTab,
    showDocumentsTab,
    showFilesTab: showFiles,
    showAgentsTab: showAgents,
    customTabSlugs: [
      ...customTabSlugs,
      ...trailingTabs.map((tab) => tab.value),
    ],
    leadingTabSlugs: leadingTabs.map((tab) => tab.value),
    showComputerTab: showDesktopItem,
    showEditorTab: showEditorItem,
    enabled: hotkeysEnabled,
  });

  useSandboxViewHotkeys({
    activeTab: resolvedTab,
    onTabChange: handleTabChange,
    showBrowserTab: tabs.some((tab) => tab.value === "browser"),
    enabled: hotkeysEnabled,
  });

  const toggleRailLabels = () => setShowLabels(!showLabels);

  const commands = buildSandboxPaletteCommands({
    activeTab: resolvedTab,
    tabs,
    showFilesTab: showFiles,
    showAgentsTab: showAgents,
    showPrdTab,
    showDesignsTab,
    showArtifactsTab,
    showDocumentsTab,
    showEditorItem,
    showDesktopItem,
    customTabs: visibleCustomTabs,
    consoleDock,
    terminalPanel,
    onTabChange: handleTabChange,
    onNewPreview: handleNewPreview,
    newPreviewDisabled,
    simpleSandboxTabs,
    showRailLabels: showLabels,
    onToggleRailLabels: toggleRailLabels,
  });

  return (
    <>
      <SidePanelTabs.Rail labelled={showLabels} className={className}>
        <SidePanelTabs.List
          value={resolvedTab}
          onValueChange={handleTabChange}
          labelled={showLabels}
        >
          {tabDescriptors.map((tab, index) => (
            <ListEnter
              key={tab.value}
              index={index}
              fast
              className={cn(
                "inline-flex",
                showLabels ? "md:w-full" : undefined,
              )}
            >
              <SandboxTabTrigger
                tab={tab}
                onPreload={tab.value === "preview" ? warmPreview : undefined}
                onReselect={onActiveTabClick}
                reselectHint={
                  tab.value === resolvedTab ? activeTabHint : undefined
                }
                layout={tabLayout(tab.value)}
              />
            </ListEnter>
          ))}
        </SidePanelTabs.List>
        {simpleSandboxTabs ? null : (
          <SandboxTabBarTools
            onNewPreview={handleNewPreview}
            newPreviewDisabled={newPreviewDisabled}
            terminalPanel={terminalPanel}
            showLabels={showLabels}
            onToggleLabels={toggleRailLabels}
          />
        )}
      </SidePanelTabs.Rail>
      <SandboxQuickOpenDialogs
        fileList={fileList}
        commands={commands}
        onShowFiles={() => handleTabChange("files")}
        hotkeysEnabled={hotkeysEnabled}
        filesEnabled={showFiles}
      />
    </>
  );
}
