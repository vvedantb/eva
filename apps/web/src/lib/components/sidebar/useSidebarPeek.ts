import { useRef, useState, type FocusEvent, type PointerEvent } from "react";

const OPEN_DELAY_MS = 120;
const CLOSE_DELAY_MS = 350;
/** An open menu or popover trigger. Plain disclosures (list groups) set `aria-expanded` without `aria-haspopup`. */
const OPEN_POPUP_SELECTOR = '[aria-haspopup][aria-expanded="true"]';

/**
 * Hover and focus state of an unpinned sidebar. The sidebar opens as an
 * overlay while the pointer or focus is inside the `<aside>`. A short open
 * delay avoids flicker on fly-by. A longer close delay forgives a pointer that
 * leaves for a moment. The sidebar stays open while a menu opened from it is
 * open, because Radix portals the menu outside the `<aside>`.
 */
export function useSidebarPeek() {
  const [peeking, setPeeking] = useState(false);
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
    }, CLOSE_DELAY_MS);
  };

  const peekProps = {
    onPointerEnter: () => schedule(true, OPEN_DELAY_MS),
    onPointerLeave: (e: PointerEvent<HTMLElement>) =>
      scheduleClose(e.currentTarget),
    onFocus: () => schedule(true, 0),
    onBlur: (e: FocusEvent<HTMLElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget)) {
        scheduleClose(e.currentTarget);
      }
    },
  };

  return { peeking, peekProps };
}
