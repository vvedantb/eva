/**
 * Comments drawer size in CSS px. The person drags its left edge for the
 * width and its bottom edge for the height. A stored height of 0 (the
 * default) means the full preview height.
 */
export const PREVIEW_COMMENTS_DRAWER = {
  defaultPx: 400,
  minPx: 280,
  maxPx: 640,
  maxShare: 0.62,
  insetPx: 8,
  storageKey: "eva-preview-comments-drawer-width",
  resizeLabel: "Resize comments",
  minHeightPx: 240,
  heightStorageKey: "eva-preview-comments-drawer-height",
  heightResizeLabel: "Resize comments height",
  offsetXStorageKey: "eva-preview-comments-drawer-offset-x",
  offsetYStorageKey: "eva-preview-comments-drawer-offset-y",
} as const;

/**
 * How far the person dragged the drawer from its default top-right place, in
 * CSS px: `x` to the left, `y` down. Both are 0 before any drag.
 */
export interface PreviewCommentsDrawerOffset {
  x: number;
  y: number;
}

/**
 * A wanted drawer offset (stored or dragged), clamped so the whole drawer, at
 * `drawerWidth` × `drawerHeight`, stays inside a preview `viewportWidth` ×
 * `viewportHeight` with the inset on every side.
 */
export function clampPreviewCommentsDrawerOffset(
  wanted: PreviewCommentsDrawerOffset,
  viewportWidth: number,
  viewportHeight: number,
  drawerWidth: number,
  drawerHeight: number,
): PreviewCommentsDrawerOffset {
  const inset = PREVIEW_COMMENTS_DRAWER.insetPx * 2;
  const clampAxis = (wantedPx: number, viewportPx: number, drawerPx: number) =>
    Math.round(
      Math.min(
        Math.max(0, viewportPx - inset - drawerPx),
        Math.max(0, Number.isFinite(wantedPx) ? wantedPx : 0),
      ),
    );
  return {
    x: clampAxis(wanted.x, viewportWidth, drawerWidth),
    y: clampAxis(wanted.y, viewportHeight, drawerHeight),
  };
}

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

/** The tallest the drawer may be: the preview height less both insets. */
export function previewCommentsDrawerMaxHeight(viewportPx: number): number {
  return Math.max(0, viewportPx - PREVIEW_COMMENTS_DRAWER.insetPx * 2);
}

/** The shortest the drawer may be; never above the max on short previews. */
export function previewCommentsDrawerMinHeight(viewportPx: number): number {
  return Math.min(
    PREVIEW_COMMENTS_DRAWER.minHeightPx,
    previewCommentsDrawerMaxHeight(viewportPx),
  );
}

/** A wanted drawer height clamped to the preview; 0 or less is full height. */
export function clampPreviewCommentsDrawerHeight(
  wantedPx: number,
  viewportPx: number,
): number {
  const max = previewCommentsDrawerMaxHeight(viewportPx);
  if (!(wantedPx > 0) || !Number.isFinite(wantedPx)) return max;
  return Math.round(
    Math.min(max, Math.max(previewCommentsDrawerMinHeight(viewportPx), wantedPx)),
  );
}

/** The height to store: 0 when the drawer is at full height, so it stays full on a taller preview. */
export function storedPreviewCommentsDrawerHeight(
  heightPx: number,
  viewportPx: number,
): number {
  return heightPx >= previewCommentsDrawerMaxHeight(viewportPx) - 1
    ? 0
    : Math.round(heightPx);
}

/** A pin's box in preview CSS px. */
export interface PreviewPinRect {
  left: number;
  top: number;
  right: number;
}

/**
 * Where a pin's thread popover sits in a preview `width` × `height`: right of
 * the pin, or left when it does not fit, and never past an edge.
 */
export function previewThreadPopoverBox(
  pin: PreviewPinRect,
  width: number,
  height: number,
): { left: number; top: number; width: number; height: number } {
  const gap = PREVIEW_COMMENTS_DRAWER.insetPx;
  const w = Math.max(0, Math.min(320, width - 2 * gap));
  const h = Math.max(0, Math.min(440, height - 2 * gap));
  const left =
    pin.right + gap + w <= width - gap
      ? pin.right + gap
      : Math.max(gap, pin.left - w - gap);
  return {
    left: Math.round(left),
    top: Math.round(Math.max(gap, Math.min(pin.top, height - h - gap))),
    width: w,
    height: h,
  };
}

/**
 * How far from the preview's right edge the toolbar keeps clear while the
 * drawer is open: the drawer plus its inset.
 */
export function previewCommentsDrawerReserve(drawerPx: number): number {
  return drawerPx + PREVIEW_COMMENTS_DRAWER.insetPx;
}

/**
 * The toolbar's reserve for a drawer `drawerPx` wide at `offset`: the drawer
 * only covers the toolbar's corner while it sits against the right edge.
 */
export function previewCommentsToolbarReserve(
  drawerPx: number,
  offset: PreviewCommentsDrawerOffset,
): number {
  return offset.x === 0 ? previewCommentsDrawerReserve(drawerPx) : 0;
}

const TOP_Z = 2147483647;
/**
 * Stacking order of the injected overlays, lowest first. The toolbar is on
 * top so the comments drawer never covers it.
 */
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

const PREVIEW_FONT_NAME = "Eva Inter";
const INTER_WOFF2 = "https://fonts.gstatic.com/s/inter/v21/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa";

/**
 * Eva's Inter under its own family name, declared on the previewed page: a
 * shadow root cannot declare fonts, and the page may load or name a different
 * Inter. Same files and ranges as the Google Fonts stylesheet Eva loads.
 */
const PREVIEW_FONT_FACE_CSS = [
  ["25L7SUc", "U+0100-02BA, U+02BD-02C5, U+02C7-02CC, U+02CE-02D7, U+02DD-02FF, U+0304, U+0308, U+0329, U+1D00-1DBF, U+1E00-1E9F, U+1EF2-1EFF, U+2020, U+20A0-20AB, U+20AD-20C4, U+2113, U+2C60-2C7F, U+A720-A7FF"],
  ["1ZL7", "U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+0304, U+0308, U+0329, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD"],
]
  .map(
    ([file, range]) =>
      `@font-face{font-family:"${PREVIEW_FONT_NAME}";font-style:normal;font-weight:100 900;font-display:swap;src:url(${INTER_WOFF2}${file}.woff2) format("woff2");unicode-range:${range};}`,
  )
  .join("");

/** Puts Eva's own Inter first when a font stack starts with Inter. */
export function withPreviewFont(fontFamily: string): string {
  return fontFamily.replace(/^\s*["']?Inter["']?(?=\s*,|\s*$)/, `"${PREVIEW_FONT_NAME}", Inter`);
}

/** Declares `PREVIEW_FONT_FACE_CSS` on the page once. */
export function ensurePreviewFontFace(): void {
  if (document.querySelector("style[data-eva-font]")) return;
  const style = document.createElement("style");
  style.setAttribute("data-eva-font", "");
  style.textContent = PREVIEW_FONT_FACE_CSS;
  (document.head ?? document.documentElement).append(style);
}
