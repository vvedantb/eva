import { useState } from "react";

let navigated = false;

export function markNavigated(): void {
  navigated = true;
}

function hasNavigated(): boolean {
  return navigated;
}

export function usePageEntrance(): boolean {
  const [animated] = useState(hasNavigated);
  return animated;
}
