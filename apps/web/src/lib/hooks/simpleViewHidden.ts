import { useQuery } from "convex/react";
import { api } from "@eva/backend";
import {
  isSimpleViewPartOn,
  type SimpleViewFlags,
} from "@eva/shared/simpleView";
import { PROJECT_PREVIEW_PANEL_TAB } from "@/lib/components/projects/projectSandboxTabs";

const SIMPLE_VIEW_SANDBOX_TABS = new Set([
  "preview",
  "browser",
  "task-preview",
  PROJECT_PREVIEW_PANEL_TAB,
  "task-browser",
  "prd",
  "designs",
  "artifacts",
  "documents",
  "replies",
  "task-replies",
]);

const WORKSPACE_SANDBOX_TABS = new Set(["editor", "computer", "files"]);

type SandboxTabFlags = SimpleViewFlags & { workspaceTabs: boolean };

/**
 * Sandbox tabs this user does not see: Simple view's sandbox tabs part keeps only Preview /
 * Browser / Plan / Designs / Artifacts / Documents / Replies, and Editor / Computer /
 * Files need the `workspaceTabs` flag. A hidden tab bounces to Preview.
 */
export function isHiddenSandboxTab(
  tab: string,
  flags: SandboxTabFlags | undefined,
): boolean {
  if (
    isSimpleViewPartOn(flags, "sandboxTabs") &&
    !SIMPLE_VIEW_SANDBOX_TABS.has(tab)
  ) {
    return true;
  }
  return flags?.workspaceTabs !== true && WORKSPACE_SANDBOX_TABS.has(tab);
}

/** `isHiddenSandboxTab` for the signed-in user (workspace tabs hidden while loading). */
export function useIsHiddenSandboxTab(): (tab: string) => boolean {
  const flags = useQuery(api.auth.getExperimentalFlags);
  return (tab) => isHiddenSandboxTab(tab, flags);
}

const SIMPLE_VIEW_HIDDEN_GLOBAL_SETTINGS_HREFS = [
  "/settings/sandboxes",
  "/settings/sandbox-status",
] as const;

/** Global Settings pages that Simple view's sandbox controls part hides (bounce to Theme). */
export function isSimpleViewHiddenGlobalSettingsPath(
  pathname: string,
): boolean {
  return SIMPLE_VIEW_HIDDEN_GLOBAL_SETTINGS_HREFS.some(
    (href) => pathname === href || pathname.startsWith(`${href}/`),
  );
}

const SIMPLE_VIEW_HIDDEN_TEAM_TABS = new Set(["codebases", "env", "connections"]);

/** Team detail tabs that Simple view's navigation part hides (bounce to Activity). */
export function isSimpleViewHiddenTeamTab(tab: string): boolean {
  return SIMPLE_VIEW_HIDDEN_TEAM_TABS.has(tab);
}
