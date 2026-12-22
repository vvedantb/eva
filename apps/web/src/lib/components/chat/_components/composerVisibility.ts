export interface ComposerElement {
  isConnected: boolean;
  getClientRects: () => { length: number };
  closest: (selectors: string) => ComposerElement | null;
}

export function isComposerVisible(
  element: ComposerElement | null | undefined,
): boolean {
  if (!element) return false;
  if (typeof document !== "undefined" && document.visibilityState !== "visible")
    return false;
  if (!element.isConnected) return false;
  if (element.getClientRects().length === 0) return false;
  return element.closest('[aria-hidden="true"]') === null;
}
