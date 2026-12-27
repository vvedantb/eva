import {
  IconClipboardList,
  IconCode,
  IconDeviceDesktop,
  IconFileText,
  IconFile,
  IconLayoutDashboard,
  IconPalette,
  solid,
} from "@vvedantb/ui/icons";
import type { Doc } from "@eva/backend";
import { slugifyAppTabName } from "@eva/shared/appTabSlug";
import { appTabIcon } from "@/lib/components/appTabs/appTabIcons";
import type { SandboxCommandTab } from "@/lib/components/sandbox/sandboxPaletteCommands";
import type { SandboxTabDescriptor } from "./SandboxTabTrigger";

const IconClipboardListSolid = solid(IconClipboardList);
const IconDeviceDesktopSolid = solid(IconDeviceDesktop);
const IconFileTextSolid = solid(IconFileText);
const IconFileSolid = solid(IconFile);
const IconLayoutDashboardSolid = solid(IconLayoutDashboard);
const IconPaletteSolid = solid(IconPalette);

interface BuildSandboxTabDescriptorsArgs {
  baseTabs: ReadonlyArray<SandboxCommandTab>;
  showBrowserActivity: boolean;
  showEditorTab: boolean;
  showComputerTab: boolean;
  showFilesTab: boolean;
  showPrdTab: boolean;
  hasPrdContent: boolean;
  showDesignsTab: boolean;
  hasDesignsContent: boolean;
  showArtifactsTab: boolean;
  artifactCount: number | undefined;
  showDocumentsTab: boolean;
  documentCount: number | undefined;
  customTabs: ReadonlyArray<Doc<"appTabs">>;
}

export function buildSandboxTabDescriptors({
  baseTabs,
  showBrowserActivity,
  showEditorTab,
  showComputerTab,
  showFilesTab,
  showPrdTab,
  hasPrdContent,
  showDesignsTab,
  hasDesignsContent,
  showArtifactsTab,
  artifactCount,
  showDocumentsTab,
  documentCount,
  customTabs,
}: BuildSandboxTabDescriptorsArgs): SandboxTabDescriptor[] {
  const descriptors: SandboxTabDescriptor[] = baseTabs.map((tab) => {
    const live = tab.value === "browser" && showBrowserActivity;
    return {
      value: tab.value,
      label: tab.label,
      icon: { Icon: tab.icon, ActiveIcon: tab.activeIcon },
      indicator: live ? "activity" : undefined,
      indicatorLabel: live ? "Agent is browsing" : undefined,
    };
  });

  if (showEditorTab) {
    descriptors.push({
      value: "editor",
      label: "Editor",
      icon: { Icon: IconCode },
    });
  }

  if (showComputerTab) {
    descriptors.push({
      value: "computer",
      label: "Computer",
      icon: {
        Icon: IconDeviceDesktop,
        ActiveIcon: IconDeviceDesktopSolid,
      },
    });
  }

  if (showFilesTab) {
    descriptors.push({
      value: "files",
      label: "Files",
      icon: {
        Icon: IconFileText,
        ActiveIcon: IconFileTextSolid,
      },
    });
  }

  if (showPrdTab) {
    descriptors.push({
      value: "prd",
      label: "Plan",
      icon: {
        Icon: IconClipboardList,
        ActiveIcon: IconClipboardListSolid,
      },
      indicator: hasPrdContent ? "content" : undefined,
      indicatorLabel: hasPrdContent ? "Plan available" : undefined,
    });
  }

  if (showDesignsTab) {
    descriptors.push({
      value: "designs",
      label: "Designs",
      icon: {
        Icon: IconPalette,
        ActiveIcon: IconPaletteSolid,
      },
      indicator: hasDesignsContent ? "content" : undefined,
      indicatorLabel: hasDesignsContent
        ? "Design variations available"
        : undefined,
    });
  }

  if (showArtifactsTab) {
    descriptors.push({
      value: "artifacts",
      label: "Artifacts",
      icon: {
        Icon: IconLayoutDashboard,
        ActiveIcon: IconLayoutDashboardSolid,
      },
      count: artifactCount,
      indicatorLabel: artifactCount
        ? `${artifactCount} artifacts in this chat`
        : undefined,
    });
  }

  if (showDocumentsTab) {
    descriptors.push({
      value: "documents",
      label: "Documents",
      icon: {
        Icon: IconFile,
        ActiveIcon: IconFileSolid,
      },
      count: documentCount,
      indicatorLabel: documentCount
        ? `${documentCount} documents in this chat`
        : undefined,
    });
  }

  for (const tab of customTabs) {
    descriptors.push({
      value: slugifyAppTabName(tab.name),
      label: tab.name,
      icon: appTabIcon(tab.icon),
    });
  }

  return descriptors;
}
