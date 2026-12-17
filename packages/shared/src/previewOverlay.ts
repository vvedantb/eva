/**
 * Layout of Eva's preview comment overlays, shared by the web drawer and the
 * annotation script the proxy injects. Keep this file free of imports: the
 * annotation script's tsconfig resolves it directly.
 */

/** Comments drawer width in CSS px. The person drags its left edge. */
export const PREVIEW_COMMENTS_DRAWER = {
  defaultPx: 400,
  minPx: 280,
  maxPx: 640,
  /** The drawer never covers more than this share of the preview. */
  maxShare: 0.62,
  /** Gap between the drawer and the preview's edges. */
  insetPx: 8,
  /** localStorage key; the web app and the preview origin each keep one. */
  storageKey: "eva-preview-comments-drawer-width",
  resizeLabel: "Resize comments",
} as const;

/** The widest the drawer may be over a preview `viewportPx` wide. */
export function previewCommentsDrawerMaxWidth(viewportPx: number): number {
  return Math.min(
    PREVIEW_COMMENTS_DRAWER.maxPx,
    Math.round(viewportPx * PREVIEW_COMMENTS_DRAWER.maxShare),
  );
}

/** The narrowest the drawer may be; never above the max on small previews. */
export function previewCommentsDrawerMinWidth(viewportPx: number): number {
  return Math.min(
    PREVIEW_COMMENTS_DRAWER.minPx,
    previewCommentsDrawerMaxWidth(viewportPx),
  );
}

/** A wanted drawer width (stored or dragged), clamped to the preview. */
export function clampPreviewCommentsDrawerWidth(
  wantedPx: number,
  viewportPx: number,
): number {
  const wanted = Number.isFinite(wantedPx)
    ? wantedPx
    : PREVIEW_COMMENTS_DRAWER.defaultPx;
  return Math.round(
    Math.min(
      previewCommentsDrawerMaxWidth(viewportPx),
      Math.max(previewCommentsDrawerMinWidth(viewportPx), wanted),
    ),
  );
}

/**
 * How far from the preview's right edge the toolbar keeps clear while the
 * drawer is open: the drawer plus its inset.
 */
export function previewCommentsDrawerReserve(drawerPx: number): number {
  return drawerPx + PREVIEW_COMMENTS_DRAWER.insetPx;
}

/**
 * Stacking order of the injected overlays, lowest first. The toolbar is on
 * top so the comments drawer never covers it.
 */
const TOP_Z = 2147483647;
export const PREVIEW_OVERLAY_Z = {
  pins: TOP_Z - 4,
  hover: TOP_Z - 3,
  drawer: TOP_Z - 2,
  commentCard: TOP_Z - 1,
  toolbar: TOP_Z,
} as const;

/** The comment pin: a grey teardrop with a white border, point at top left. */
export const PREVIEW_PIN = {
  sizePx: 24,
  fill: "#3f3f46",
  border: "#fff",
  borderPx: 2,
} as const;

/**
 * The bare pin (no count or avatar) as an SVG: a circle whose top-left quarter
 * is a square corner, which is what the pin's `border-radius: 0 50% 50% 50%`
 * draws.
 */
export function previewPinSvg(): string {
  const { sizePx: size, fill, border, borderPx: stroke } = PREVIEW_PIN;
  const edge = stroke / 2;
  const radius = size / 2 - edge;
  const centre = size / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><path d="M${edge} ${edge}H${centre}A${radius} ${radius} 0 1 1 ${edge} ${centre}Z" fill="${fill}" stroke="${border}" stroke-width="${stroke}" stroke-linejoin="miter"/></svg>`;
}

/**
 * The select-element cursor: the bare pin, hotspot on its point. Falls back to
 * a crosshair where custom cursors are not drawn.
 */
export const PREVIEW_PIN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(previewPinSvg())}") ${PREVIEW_PIN.borderPx / 2} ${PREVIEW_PIN.borderPx / 2}, crosshair`;
