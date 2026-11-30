import { useRef, useState, type FocusEvent, type PointerEvent } from "react";

const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 350;
const OPEN_MENU_OR_POPOVER_TRIGGER = '[aria-haspopup][aria-expanded="true"]';

function isInPanel(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(".vt-panel") !== null;
}

function railLinkPathname(target: EventTarget | null): string | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest("[data-sidebar-rail] a[href]");
  if (!(link instanceof HTMLAnchorElement)) return null;
  return link.pathname;
}

/**
 * Hover and focus state of an unpinned sidebar. The panel opens as an
 * overlay when the pointer or focus is on a rail tile (a rail link), not on
 * the empty rail around the tiles. It stays open while the pointer or focus is
 * on a tile or in the panel. A short open delay avoids flicker on fly-by. A
 * longer close delay forgives a pointer that crosses the gap to the panel. The sidebar stays open while a menu opened from it is
 * open, because Radix portals the menu outside the `<aside>`.
 *
 * `previewPath` is the destination of the rail tile last hovered. The panel
 * shows that page's panel until the sidebar closes, without navigating.
 */
export function useSidebarPeek() {
  const [peeking, setPeeking] = useState(false);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const schedule = (next: boolean, delayMs: number) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setPeeking(next), delayMs);
  };

  const scheduleClose = (aside: HTMLElement) => {
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      if (aside.querySelector(OPEN_MENU_OR_POPOVER_TRIGGER)) return;
      setPeeking(false);
      setPreviewPath(null);
    }, CLOSE_DELAY_MS);
  };

  const cancelClose = () => window.clearTimeout(timer.current);

  const peekProps = {
    onPointerOver: (e: PointerEvent<HTMLElement>) => {
      const path = railLinkPathname(e.target);
      if (path !== null) {
        setPreviewPath(path);
        if (peeking) cancelClose();
        else schedule(true, OPEN_DELAY_MS);
        return;
      }
      if (isInPanel(e.target)) {
        cancelClose();
        return;
      }
      scheduleClose(e.currentTarget);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) =>
      scheduleClose(e.currentTarget),
    onFocus: (e: FocusEvent<HTMLElement>) => {
      const path = railLinkPathname(e.target);
      if (path !== null) {
        setPreviewPath(path);
        schedule(true, 0);
      } else if (isInPanel(e.target)) {
        cancelClose();
      }
    },
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if (
        railLinkPathname(e.relatedTarget) === null &&
        !isInPanel(e.relatedTarget)
      ) {
        scheduleClose(e.currentTarget);
      }
    },
  };

  return { peeking, previewPath, peekProps };
}
