/**
 * Live cursors point at elements, not viewport percentages: teammates see the
 * same route and data, so the DOM tree matches even when window sizes differ.
 * A path is `tag:index` steps from `<html>`; the tag check makes a path that
 * lands on a different tree resolve to null, and callers fall back to the
 * viewport percentage.
 */

/** Overlays (follow layer, cursor layer) that must never become an anchor. */
export const CURSOR_IGNORE_ATTR = "data-cursor-ignore";
const IGNORE_SELECTOR = `[${CURSOR_IGNORE_ATTR}]`;

const HOVER_TARGET_SELECTOR = [
  "a[href]",
  "button",
  "input",
  "textarea",
  "select",
  "summary",
  "[contenteditable=true]",
  "[role=button]",
  "[role=link]",
  "[role=tab]",
  "[role=menuitem]",
  "[role=option]",
  "[role=checkbox]",
  "[role=switch]",
].join(",");

export function elementPath(element: Element): string {
  const root = document.documentElement;
  const steps: string[] = [];
  let node = element;
  while (node !== root) {
    const parent = node.parentElement;
    if (parent === null) break;
    const index = Array.from(parent.children).indexOf(node);
    steps.push(`${node.tagName.toLowerCase()}:${index}`);
    node = parent;
  }
  return steps.reverse().join(">");
}

export function resolveElementPath(path: string): Element | null {
  let node: Element = document.documentElement;
  if (path === "") return node;
  for (const step of path.split(">")) {
    const [tag, index] = step.split(":");
    const child = node.children.item(Number(index));
    if (child === null || child.tagName.toLowerCase() !== tag) return null;
    node = child;
  }
  return node;
}

export function elementUnderPoint(x: number, y: number): Element | null {
  for (const element of document.elementsFromPoint(x, y)) {
    if (element.closest(IGNORE_SELECTOR) === null) return element;
  }
  return null;
}

export function hoverTargetOf(element: Element): Element | null {
  return element.closest(HOVER_TARGET_SELECTOR);
}

export function isIgnoredForCursor(element: Element): boolean {
  return element.closest(IGNORE_SELECTOR) !== null;
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Where (0..1 on each axis) a point sits inside an element's box. */
export function pointWithin(
  element: Element,
  x: number,
  y: number,
): { ax: number; ay: number } {
  const rect = element.getBoundingClientRect();
  return {
    ax: rect.width > 0 ? clampUnit((x - rect.left) / rect.width) : 0,
    ay: rect.height > 0 ? clampUnit((y - rect.top) / rect.height) : 0,
  };
}

/** How far down a scroll container is, 0..1, so different heights still line up. */
export function scrollRatio(element: Element): number | null {
  const range = element.scrollHeight - element.clientHeight;
  if (range <= 0) return null;
  return clampUnit(element.scrollTop / range);
}

export function applyScrollRatio(element: Element, ratio: number): void {
  const range = element.scrollHeight - element.clientHeight;
  if (range <= 0) return;
  element.scrollTop = Math.round(ratio * range);
}
