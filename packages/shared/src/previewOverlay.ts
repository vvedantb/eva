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
} as const;

export function previewCommentsDrawerMaxWidth(viewportPx: number): number {
  return Math.min(
    PREVIEW_COMMENTS_DRAWER.maxPx,
    Math.round(viewportPx * PREVIEW_COMMENTS_DRAWER.maxShare),
  );
}

export function previewCommentsDrawerMinWidth(viewportPx: number): number {
  return Math.min(
    PREVIEW_COMMENTS_DRAWER.minPx,
    previewCommentsDrawerMaxWidth(viewportPx),
  );
}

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

export function previewCommentsDrawerMaxHeight(viewportPx: number): number {
  return Math.max(0, viewportPx - PREVIEW_COMMENTS_DRAWER.insetPx * 2);
}

export function previewCommentsDrawerMinHeight(viewportPx: number): number {
  return Math.min(
    PREVIEW_COMMENTS_DRAWER.minHeightPx,
    previewCommentsDrawerMaxHeight(viewportPx),
  );
}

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

export function storedPreviewCommentsDrawerHeight(
  heightPx: number,
  viewportPx: number,
): number {
  return heightPx >= previewCommentsDrawerMaxHeight(viewportPx) - 1
    ? 0
    : Math.round(heightPx);
}

export interface PreviewPinRect {
  left: number;
  top: number;
  right: number;
}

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

export function previewCommentsDrawerReserve(drawerPx: number): number {
  return drawerPx + PREVIEW_COMMENTS_DRAWER.insetPx;
}

const TOP_Z = 2147483647;
export const PREVIEW_OVERLAY_Z = {
  pins: TOP_Z - 4,
  hover: TOP_Z - 3,
  drawer: TOP_Z - 2,
  commentCard: TOP_Z - 1,
  toolbar: TOP_Z,
} as const;

export const PREVIEW_PIN = {
  sizePx: 24,
  fill: "#3f3f46",
  border: "#fff",
  borderPx: 2,
} as const;

export function previewPinSvg(): string {
  const { sizePx: size, fill, border, borderPx: stroke } = PREVIEW_PIN;
  const edge = stroke / 2;
  const radius = size / 2 - edge;
  const centre = size / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}"><path d="M${edge} ${edge}H${centre}A${radius} ${radius} 0 1 1 ${edge} ${centre}Z" fill="${fill}" stroke="${border}" stroke-width="${stroke}" stroke-linejoin="miter"/></svg>`;
}

export const PREVIEW_PIN_CURSOR = `url("data:image/svg+xml,${encodeURIComponent(previewPinSvg())}") ${PREVIEW_PIN.borderPx / 2} ${PREVIEW_PIN.borderPx / 2}, crosshair`;
