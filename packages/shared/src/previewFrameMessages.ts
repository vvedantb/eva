export const PREVIEW_FRAME_MESSAGE = {
  navigation: "navigation",
  unload: "eva-preview-unload",
  reload: "eva-preview-reload",
  paint: "eva-preview-paint",
  historyBack: "eva-preview-history-back",
  historyForward: "eva-preview-history-forward",
  annotateReady: "eva-preview-annotate-ready",
  annotateSelected: "eva-preview-annotate-selected",
  annotateRect: "eva-preview-annotate-rect",
  annotateDismissed: "eva-preview-annotate-dismissed",
  screenshot: "eva-preview-screenshot",
  screenshotError: "eva-preview-screenshot-error",
  snapshot: "eva-preview-snapshot",
  snapshotError: "eva-preview-snapshot-error",
  webMcpTools: "eva-preview-webmcp-tools",
  webMcpResult: "eva-preview-webmcp-result",
  webMcpError: "eva-preview-webmcp-error",
  toolbarAction: "eva-preview-toolbar-action",
  annotateMode: "eva-preview-annotate-mode",
  annotateClear: "eva-preview-annotate-clear",
  screenshotCapture: "eva-preview-screenshot-capture",
  snapshotCapture: "eva-preview-snapshot-capture",
  webMcpList: "eva-preview-webmcp-list",
  webMcpInvoke: "eva-preview-webmcp-invoke",
  toolbarState: "eva-preview-toolbar-state",
  toolbarDrawerInset: "eva-preview-toolbar-drawer-inset",
  toast: "eva-preview-toast",
  commentPins: "eva-preview-comment-pins",
  commentPinOpen: "eva-preview-comment-pin-open",
  commentPinResolve: "eva-preview-comment-pin-resolve",
  commentPinsDetached: "eva-preview-comment-pins-detached",
  commentReveal: "eva-preview-comment-reveal",
} as const;

export type PreviewToastTone = "success" | "error";

export const PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY = "C";

export interface PreviewHotkey {
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

export interface PreviewToolbarTheme {
  fontFamily: string;
  surface: string;
  surfaceText: string;
  barShadow: string;
  tipShadow: string;
  tipRadius: string;
  idleText: string;
  hoverBg: string;
  hoverText: string;
  activeBg: string;
  activeText: string;
  badgeBg: string;
  badgeText: string;
  disc: string;
  destructive: string;
  border: string;
  primary: string;
  primaryText: string;
  field: string;
  popover: string;
  muted: string;
  warning: string;
  inputBorder: string;
  focusBorder: string;
  secondaryText: string;
  avatarBg: string;
  avatarText: string;
  tabTrack: string;
  tabPill: string;
  inputBackground: string;
  colorScheme: "light" | "dark";
}
