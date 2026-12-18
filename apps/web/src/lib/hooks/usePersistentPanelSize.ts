import { useEffect, useRef, useState } from "react";
import type { Layout, PanelSize } from "react-resizable-panels";
import { useLocalStorage } from "usehooks-ts";

/**
 * Panel ids for a two-panel `Group`. A group's `Layout` is keyed by panel id, so
 * the ids have to be stable across mounts — the library's `useId` fallback is
 * not, which would make a saved layout unreadable next mount.
 */
export const LEFT_PANEL_ID = "left";
export const RIGHT_PANEL_ID = "right";
export const TOP_PANEL_ID = "top";
export const BOTTOM_PANEL_ID = "bottom";

type PanelPlacement = "left" | "right" | "top" | "bottom";

interface PersistentPanelSizeOptions {
  storageKey: string;
  panel: PanelPlacement;
  defaultSize: string;
}

interface PersistentPanelSize {
  initialSize: string;
  savedSize: string;
  onLayoutChanged: (layout: Layout) => void;
}

export function usePersistentPanelSize({
  storageKey,
  panel,
  defaultSize,
}: PersistentPanelSizeOptions): PersistentPanelSize {
  const [storedSize, setSavedSize] = useLocalStorage(
    `${storageKey}:size`,
    defaultSize,
  );
  const savedSize = usableStoredSize(storedSize, defaultSize);
  const [initialSize] = useState(savedSize);
  const isMounted = useRef(false);
  useEffect(() => {
    isMounted.current = true;
  }, []);

  const onLayoutChanged = (layout: Layout) => {
    if (!isMounted.current) return;
    const percentage = panelPercentage(layout, panel);
    if (percentage === null || percentage === 0) return;
    setSavedSize(`${percentage}%`);
  };

  return { initialSize, savedSize, onLayoutChanged };
}

/**
 * True when a panel's reported size describes a laid-out panel.
 *
 * A panel inside a `display: none` subtree — how the sessions layout keeps the
 * last few session shells mounted — measures 0px inside a 0px group, and the
 * library derives the percentage as `panelWidth / groupWidth`, so the report
 * arrives as `NaN`. That is not a layout change and must not be mistaken for
 * one: `NaN === 0` is false, so a collapsed panel that gets hidden would
 * otherwise read back as expanded, and `${NaN}%` would be stored as the width
 * to re-expand to.
 */
export function isMeasuredPanelSize(size: PanelSize): boolean {
  return Number.isFinite(size.asPercentage);
}

export function isCollapsedPanelSize(
  size: PanelSize,
  collapsedSizePx: number,
  minSizePx = 0,
): boolean {
  if (collapsedSizePx <= 0) return size.asPercentage === 0;
  if (size.inPixels <= collapsedSizePx + 1) return true;
  return minSizePx > collapsedSizePx && size.inPixels < minSizePx;
}

export function usableStoredSize(size: string, defaultSize: string): string {
  return Number.isFinite(parseFloat(size)) ? size : defaultSize;
}

export function usableExpandedPanelSize(
  size: string,
  defaultSize: string,
  minSizePx: number,
  groupWidthPx: number,
): string {
  const usable = usableStoredSize(size, defaultSize);
  if (minSizePx <= 0 || groupWidthPx <= 0) return usable;
  if (!usable.endsWith("%")) return usable;
  const percentage = Number(usable.slice(0, -1));
  if (!Number.isFinite(percentage)) return defaultSize;
  const pixels = (percentage / 100) * groupWidthPx;
  return pixels + 1 < minSizePx ? defaultSize : usable;
}

export function panelPercentage(
  layout: Layout,
  panel: PanelPlacement,
): number | null {
  const primaryId =
    panel === "left" || panel === "right" ? LEFT_PANEL_ID : TOP_PANEL_ID;
  const secondaryId =
    panel === "left" || panel === "right" ? RIGHT_PANEL_ID : BOTTOM_PANEL_ID;
  const primary = layout[primaryId];
  const secondary = layout[secondaryId];
  if (primary === undefined || secondary === undefined) return null;
  if (!Number.isFinite(primary) || !Number.isFinite(secondary)) return null;
  const total = primary + secondary;
  if (total <= 0) return null;
  const selected = panel === "left" || panel === "top" ? primary : secondary;
  return (selected / total) * 100;
}

export function complementaryPercentage(
  size: string,
  fallback: string,
): string {
  if (!size.endsWith("%")) return fallback;
  const percentage = Number(size.slice(0, -1));
  if (!Number.isFinite(percentage)) return fallback;
  return `${100 - percentage}%`;
}
