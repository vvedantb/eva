import { dockPopIn, dockPopOut } from "@vvedantb/ui";
import { useRef, useState, type FocusEvent, type PointerEvent } from "react";

const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 350;
const OPEN_MENU_OR_POPOVER_TRIGGER = '[aria-haspopup][aria-expanded="true"]';

function isInPanel(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".vt-panel") !== null;
}

function railLink(target: EventTarget | null): HTMLAnchorElement | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest("[data-sidebar-rail] a[href]");
  return link instanceof HTMLAnchorElement ? link : null;
}

function dockPanel(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-shell-dock-panel]");
}

/**
 * Hover and focus state of an unpinned sidebar. The panel opens as an
 * overlay when the pointer or focus is on a rail tile (a rail link), not on
 * the empty rail around the tiles. It stays open while the pointer or focus is
 * on a tile or in the panel. A short open delay avoids flicker on fly-by. A
 * longer close delay forgives a pointer that crosses the gap to the panel.
 * The sidebar stays open while a menu opened from it is open, because Radix
 * portals the menu outside the `<aside>`.
 *
 * Opening grows the panel out of the hovered tile and closing shrinks it back
 * into the last one, with the package dock motion the sandbox card uses.
 * Moving between tiles while open only swaps the content. Page motion off
 * skips the motion.
 *
 * `previewPath` is the destination of the rail tile last hovered. The panel
 * shows that page's panel until the sidebar closes, without navigating.
 */
export function useSidebarPeek() {
  const [peeking, setPeeking] = useState(false);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const open = useRef(false);
  const tile = useRef<HTMLElement | null>(null);

  const cancelPending = () => window.clearTimeout(timer.current);

  const scheduleOpen = (delayMs: number) => {
    cancelPending();
    if (open.current) return;
    timer.current = window.setTimeout(() => {
      open.current = true;
      setPeeking(true);
      requestAnimationFrame(() => {
        const panel = dockPanel();
        if (panel) dockPopIn(panel, tile.current, "left");
      });
    }, delayMs);
  };

  const scheduleClose = (aside: HTMLElement) => {
    cancelPending();
    if (!open.current) return;
    timer.current = window.setTimeout(() => {
      if (aside.querySelector(OPEN_MENU_OR_POPOVER_TRIGGER)) return;
      dockPopOut(dockPanel(), tile.current, "left", () => {
        open.current = false;
        setPeeking(false);
        setPreviewPath(null);
      });
    }, CLOSE_DELAY_MS);
  };

  const onTile = (link: HTMLAnchorElement, delayMs: number) => {
    tile.current = link;
    setPreviewPath(link.pathname);
    scheduleOpen(delayMs);
  };

  const peekProps = {
    onPointerOver: (e: PointerEvent<HTMLElement>) => {
      const link = railLink(e.target);
      if (link) {
        onTile(link, OPEN_DELAY_MS);
        return;
      }
      if (isInPanel(e.target)) {
        cancelPending();
        return;
      }
      scheduleClose(e.currentTarget);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) =>
      scheduleClose(e.currentTarget),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      const link = railLink(e.target);
      if (link) onTile(link, 0);
      else if (isInPanel(e.target)) cancelPending();
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if (railLink(e.relatedTarget) === null && !isInPanel(e.relatedTarget)) {
        scheduleClose(e.currentTarget);
      }
    },
  };

  return { peeking, previewPath, peekProps };
}
