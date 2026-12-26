import { PREVIEW_OVERLAY_Z } from "@eva/shared/previewOverlay";
import { mountPreviewSelectGlow } from "@eva/shared/previewSelectGlow";

let glow: HTMLDivElement | null = null;

export function setSelectGlow(active: boolean): void {
  if (!active) {
    glow?.remove();
    glow = null;
    return;
  }
  if (glow) return;
  glow = document.createElement("div");
  glow.setAttribute("data-eva-annotate-overlay", "1");
  glow.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${PREVIEW_OVERLAY_Z.pins};`;
  mountPreviewSelectGlow(glow);
  document.documentElement.appendChild(glow);
}
