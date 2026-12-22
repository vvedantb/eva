import type { SidebarResizeOptions } from "@vvedantb/ui";

export const LEGACY_SIDEBAR_TOTAL_WIDTH_KEY = "eva-sidebar-width";
export const SIDEBAR_PANEL_WIDTH_KEY = "eva-sidebar-panel-width";
export const SIDEBAR_RAIL_WIDTH_PX = 56;

export const SIDEBAR_RESIZE: SidebarResizeOptions = {
  storageKey: SIDEBAR_PANEL_WIDTH_KEY,
  defaultWidth: 264,
  minWidth: 184,
  maxWidth: 424,
};

const SHELL_ROUTE_BOTTOM_INSET = "pb-[env(safe-area-inset-bottom)]";

export const SHELL_VIEWPORT_ROUTE_CLASS = `h-[calc(100dvh-var(--app-shell-mobile-header-height,0px))] overflow-hidden md:h-dvh ${SHELL_ROUTE_BOTTOM_INSET}`;

export const SHELL_DOCUMENT_ROUTE_CLASS = `min-h-[calc(100dvh-var(--app-shell-mobile-header-height,0px))] md:min-h-dvh ${SHELL_ROUTE_BOTTOM_INSET}`;
