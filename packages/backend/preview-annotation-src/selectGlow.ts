import { PREVIEW_OVERLAY_Z } from "@eva/shared/previewOverlay";
import { PREVIEW_SELECT_GLOW_SHADOW } from "@eva/shared/previewComments";

let glow: HTMLDivElement | null = null;

/** A fixed, click-through glow around the whole page while select mode is on. */
export function setSelectGlow(active: boolean): void {
  if (!active) {
    glow?.remove();
    glow = null;
    return;
  }
  if (glow) return;
  glow = document.createElement("div");
  glow.setAttribute("data-eva-annotate-overlay", "1");
  glow.style.cssText = `position:fixed;inset:0;pointer-events:none;z-index:${PREVIEW_OVERLAY_Z.pins};box-sizing:border-box;box-shadow:${PREVIEW_SELECT_GLOW_SHADOW};`;
  document.documentElement.appendChild(glow);
}
