export type NavDirection = "down" | "up";
export type NavSource = "rail" | "nav";

const CLICK_WINDOW_MS = 1000;

let pending: { source: NavSource; direction: NavDirection; at: number } | null =
  null;

function directionBetween(from: Element, to: Element): NavDirection | null {
  const a = from.getBoundingClientRect().top;
  const b = to.getBoundingClientRect().top;
  if (a === b) return null;
  return b > a ? "down" : "up";
}

function onNavClick(event: MouseEvent): void {
  if (!(event.target instanceof Element)) return;
  const tile = event.target.closest("[data-rail-tile]");
  if (tile !== null) {
    if (tile.hasAttribute("data-active")) return;
    const active = document.querySelector("[data-rail-tile][data-active]");
    const direction = active && directionBetween(active, tile);
    if (direction) pending = { source: "rail", direction, at: performance.now() };
    return;
  }
  const link = event.target.closest(".vt-panel a[href]");
  if (link === null || link.getAttribute("aria-current") === "page") return;
  const current = link
    .closest(".vt-panel")
    ?.querySelector('a[aria-current="page"]');
  const direction = current && directionBetween(current, link);
  if (direction) pending = { source: "nav", direction, at: performance.now() };
}

if (typeof document !== "undefined") {
  document.addEventListener("click", onNavClick, true);
}

export function takeNavDirection(): {
  source: NavSource;
  direction: NavDirection;
} | null {
  const click = pending;
  pending = null;
  if (click === null || performance.now() - click.at > CLICK_WINDOW_MS) {
    return null;
  }
  return { source: click.source, direction: click.direction };
}
