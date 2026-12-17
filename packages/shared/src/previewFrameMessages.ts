/**
 * `type` names of the postMessage protocol between Eva and a preview iframe.
 * Senders and receivers live in three places that cannot share runtime code
 * freely: the web app, the auth proxy's nav-sync script (a String.raw template
 * in `_sandbox_runtime/previewProxy.ts`, which interpolates these), and the
 * bundled annotation script (`preview-annotation-src`, which type-imports them
 * so its literals are checked). Keep this file free of imports: the annotation
 * script's tsconfig resolves it directly.
 */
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

/** How a preview toast looks: a confirmation or a failure. */
export type PreviewToastTone = "success" | "error";

/**
 * Default key for "Select element". The shortcut registry uses it as the
 * rebindable default; a direct sandbox link has no Eva settings, so its
 * toolbar uses it as is.
 */
export const PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY = "C";

/**
 * A resolved key combo sent to the page, so the injected script can match it
 * without the hotkey library. `Mod` is already resolved for the platform.
 */
export interface PreviewHotkey {
  key: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
  meta: boolean;
}

/**
 * Resolved colours of Eva's own design tokens, read from the live app by Eva
 * and sent in, so the toolbar matches Eva's bar in light and dark. The page
 * cannot see Eva's CSS variables; the toolbar's own light and dark palettes
 * cover a direct link.
 */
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
