import type { SyntheticEvent } from "react";

/**
 * The event bubbled through React from a menu or dialog portalled out of this
 * element, so that overlay has already handled its own keys.
 */
export function isFromPortal(event: SyntheticEvent<HTMLElement>): boolean {
  return !(event.target instanceof Node && event.currentTarget.contains(event.target));
}
