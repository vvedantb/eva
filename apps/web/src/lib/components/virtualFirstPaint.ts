/**
 * Rows a Virtuoso list paints in its first render, before it measures: about
 * one screen of cards. Without it the list paints empty, then fills a frame
 * later, so a board or list first shows its headers with no rows.
 */
export function firstPaintItemCount(total: number): number {
  return Math.min(total, 12);
}
