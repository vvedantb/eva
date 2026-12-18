interface Rect {
  left: number;
  top: number;
  width: number;
  height: number;
}

const CARD_WIDTH = 320;
const CARD_ESTIMATED_HEIGHT = 220;
const CARD_GAP = 8;
const EDGE = 8;

/**
 * Where the comment card sits for a selected element (`target`, in viewport
 * px): under the element, a little in from its left edge, kept inside
 * `layer`. `cardHeight` is the measured height, or null before the first
 * measure.
 */
export function placeAnnotationCard(
  target: Rect,
  layer: { left: number; top: number; right: number; bottom: number },
  cardHeight: number | null,
): { left: number; top: number } {
  const left = target.left + Math.min(target.width, 40);
  const top = target.top + target.height + CARD_GAP;
  const minLeft = layer.left + EDGE;
  const cardWidth = Math.min(CARD_WIDTH, window.innerWidth - 32);
  const maxLeft = Math.max(minLeft, layer.right - cardWidth - EDGE);
  const minTop = layer.top + EDGE;
  const maxTop = Math.max(
    minTop,
    layer.bottom - (cardHeight ?? CARD_ESTIMATED_HEIGHT) - EDGE,
  );
  return {
    left: Math.min(Math.max(minLeft, left), maxLeft),
    top: Math.min(Math.max(minTop, top), maxTop),
  };
}
