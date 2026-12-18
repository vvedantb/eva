import type { EvaSession } from "./previewCommentsApi";
import type { PreviewCommentAnchor } from "./previewComments";
import type { PreviewPinRect } from "./previewOverlay";

export const PREVIEW_COMMENTS_UI_PATH = "/__eva_preview_proxy/comments-ui.js";

export const PREVIEW_COMMENTS_UI_ROUTE = "/preview-comments/ui.js";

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
}

export interface PreviewCommentsUiModule {
  mount: (options: {
    session: EvaSession | null;
    host: PreviewCommentsUiHost;
  }) => PreviewCommentsUi;
}
