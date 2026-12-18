import type { PreviewPinRect } from "@eva/shared/previewOverlay";

/** A pin click: which comment to show, and a count so the same pin can be clicked again. */
export interface PinFocus {
  id: string;
  seq: number;
}

/** A pin's thread popover: the comment and its pin's box in the page. */
export interface PinPopover {
  id: string;
  pin: PreviewPinRect;
}
