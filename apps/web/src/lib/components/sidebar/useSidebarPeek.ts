import { useRef, useState, type FocusEvent, type PointerEvent } from "react";

const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 350;
/** An open menu or popover trigger. Plain disclosures (list groups) set `aria-expanded` without `aria-haspopup`. */
const OPEN_POPUP_SELECTOR = '[aria-haspopup][aria-expanded="true"]';

/** Pathname of the rail link under the pointer, or null off the rail. */
function railLinkPathname(target: EventTarget): string | null {
  if (!(target instanceof Element)) return null;
  const link = target.closest("[data-sidebar-rail] a[href]");
  if (!(link instanceof HTMLAnchorElement)) return null;
  return link.pathname;
}

/**
 * Hover and focus state of an unpinned sidebar. The sidebar opens as an
 * overlay while the pointer or focus is inside the `<aside>`. A short open
 * delay avoids flicker on fly-by. A longer close delay forgives a pointer that
 * leaves for a moment. The sidebar stays open while a menu opened from it is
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
      if (aside.querySelector(OPEN_POPUP_SELECTOR)) return;
      setPeeking(false);
      setPreviewPath(null);
    }, CLOSE_DELAY_MS);
  };

  const peekProps = {
    onPointerEnter: () => schedule(true, OPEN_DELAY_MS),
    onPointerOver: (e: PointerEvent<HTMLElement>) => {
      const path = railLinkPathname(e.target);
      if (path !== null) setPreviewPath(path);
    },
    onPointerLeave: (e: PointerEvent<HTMLElement>) =>
      scheduleClose(e.currentTarget),
    onFocus: () => schedule(true, 0),
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        scheduleClose(e.currentTarget);
      }
    },
  };

  return { peeking, previewPath, peekProps };
}
