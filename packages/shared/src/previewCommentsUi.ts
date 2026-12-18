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

/** The global the bundle sets when it runs. */
export const PREVIEW_COMMENTS_UI_GLOBAL = "__evaPreviewCommentsUi";

export interface PreviewViewportRect {
  top: number;
  left: number;
  width: number;
  height: number;
}

/** A comment's place in the page, for pins and View. */
export interface PreviewCommentsUiTarget {
  id: string;
  pagePath: string;
  anchor: PreviewCommentAnchor | null;
}

/**
 * What the comment UI asks of the page script.
 * - `onDrawerClose`: the drawer closed (its ✕, Escape, or `closeDrawer`).
 * - `onDrawerWidth`: the drawer's width in px; the toolbar keeps left of it.
 * - `onView`: reveal the comment's element, opening its page first if needed.
 * - `onOpenPage`: a page link in the drawer; load the page and reopen the drawer there.
 * - `onCommentsChanged`: a resolve or reply changed the comments; refresh the pins.
 */
export interface PreviewCommentsUiHost {
  onDrawerClose: () => void;
  onDrawerWidth: (widthPx: number) => void;
  onSelectElement: () => void;
  onView: (target: PreviewCommentsUiTarget) => void;
  onOpenPage: (pagePath: string) => void;
  onCommentsChanged: () => void;
}

/**
 * The card over a selected element. `mode` "copy": no Eva session, so the card
 * copies the note for Eva instead. `onSubmit` sends (or copies) the note with
 * the uploaded files' storage ids; it resolves with an error to show the card
 * again with the draft, or null when done.
 */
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

/**
 * The mounted comment UI. `openDrawer` opens at one comment when `focusId` is
 * set; `openPopover` shows a pin's thread beside the pin while the drawer is
 * closed; `setDetached` lists the comments whose element is not on this page.
 */
export interface PreviewCommentsUi {
  openCard: (card: PreviewCommentsUiCard) => PreviewCommentsUiCardHandle;
  openDrawer: (focusId?: string) => void;
  closeDrawer: () => void;
  isDrawerOpen: () => boolean;
  openPopover: (id: string, pin: PreviewPinRect) => void;
  setDetached: (ids: string[]) => void;
}

export interface PreviewCommentsUiModule {
  mount: (options: {
    session: EvaSession | null;
    host: PreviewCommentsUiHost;
  }) => PreviewCommentsUi;
}
