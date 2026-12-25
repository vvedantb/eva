import type { EvaSession } from "./previewCommentsApi";
import type { PreviewCommentAnchor } from "./previewComments";
import type { PreviewPinRect } from "./previewOverlay";

/**
 * The contract between a direct link's injected script and Eva's comment UI
 * bundle (`/__eva_preview_proxy/comments-ui.js`). The script loads the bundle
 * on first use and calls `mount`; the bundle draws Eva's own card, drawer and
 * thread popover in a shadow root, and calls back for what only the script
 * can do (snapshots, pins, the toolbar, navigation).
 */
export const PREVIEW_COMMENTS_UI_PATH = "/__eva_preview_proxy/comments-ui.js";

/** The Convex HTTP route the preview proxy fetches the bundle from, once per proxy. */
export const PREVIEW_COMMENTS_UI_ROUTE = "/preview-comments/ui.js";

/**
 * The global Convex sets before the bundle at `PREVIEW_COMMENTS_UI_ROUTE`:
 * the Convex URL the comment UI subscribes to. It comes with the bundle, not
 * the proxy session, so a proxy started before a deploy still gets it.
 */
export const PREVIEW_COMMENTS_CLOUD_GLOBAL = "__evaPreviewCommentsCloud";

/** Marks the bundle's shadow host, so the page script can tell its keys apart. */
export const PREVIEW_COMMENTS_UI_ATTRIBUTE = "data-eva-comments-ui";

/** The global the bundle sets when it runs. */
export const PREVIEW_COMMENTS_UI_GLOBAL = "__evaPreviewCommentsUi";

export interface PreviewViewportRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface PreviewCommentsUiTarget {
  id: string;
  pagePath: string;
  anchor: PreviewCommentAnchor | null;
}

export interface PreviewCommentsUiHost {
  onDrawerClose: () => void;
  onDrawerWidth: (widthPx: number) => void;
  onSelectElement: () => void;
  onView: (target: PreviewCommentsUiTarget) => void;
  onOpenPage: (pagePath: string) => void;
  onCommentsChanged: () => void;
}

export interface PreviewCommentsUiCard {
  rect: PreviewViewportRect;
  mode: "send" | "copy";
  onSubmit: (note: string, attachments: string[]) => Promise<string | null>;
  onCancel: () => void;
}

export interface PreviewCommentsUiCardHandle {
  reposition: (rect: PreviewViewportRect) => void;
  close: () => void;
}

export interface PreviewCommentsUi {
  openCard: (card: PreviewCommentsUiCard) => PreviewCommentsUiCardHandle;
  openDrawer: (focusId?: string) => void;
  closeDrawer: () => void;
  isDrawerOpen: () => boolean;
  openPopover: (id: string, pin: PreviewPinRect) => void;
  setDetached: (ids: string[]) => void;
  setSelectShortcut: (binding: string) => void;
  setLiveCursors: (live: boolean) => void;
}

export interface PreviewCommentsUiModule {
  mount: (options: {
    session: EvaSession | null;
    host: PreviewCommentsUiHost;
  }) => PreviewCommentsUi;
}
