import type { PreviewPinRect } from "@eva/shared/previewOverlay";

export interface PinFocus {
  id: string;
  seq: number;
}

export interface PinPopover {
  id: string;
  pin: PreviewPinRect;
}
