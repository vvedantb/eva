import { dockPopOut } from "@vvedantb/ui";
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

function dockCard(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".vt-panel-card");
}

function dockArrow(): HTMLElement | null {
  return document.querySelector<HTMLElement>(".vt-panel [data-dock-arrow]");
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
 * `tile` is the rail tile last hovered. `SidebarPanel` passes it to
 * `useDockArrow`, which grows the card out of it and points the arrow at it.
 * Closing shrinks the card and the arrow back into it here, with the package
 * dock motion the sandbox card uses. Page motion off skips the motion.
 *
 * `previewPath` is the destination of the rail tile last hovered. The panel
 * shows that page's panel until the sidebar closes, without navigating.
 */
export function useSidebarPeek() {
  const [peeking, setPeeking] = useState(false);
  const [previewPath, setPreviewPath] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const open = useRef(false);
  const [tile, setTile] = useState<HTMLElement | null>(null);

  const cancelPending = () => window.clearTimeout(timer.current);

  const scheduleOpen = (delayMs: number) => {
    cancelPending();
    if (open.current) return;
    timer.current = window.setTimeout(() => {
      open.current = true;
      setPeeking(true);
    }, delayMs);
  };

  const scheduleClose = (aside: HTMLElement) => {
    cancelPending();
    if (!open.current) return;
    timer.current = window.setTimeout(() => {
      if (aside.querySelector(OPEN_MENU_OR_POPOVER_TRIGGER)) return;
      dockPopOut(
        dockCard(),
        tile,
        "left",
        () => {
          open.current = false;
          setPeeking(false);
          setPreviewPath(null);
        },
        dockArrow(),
      );
    }, CLOSE_DELAY_MS);
  };

  const onTile = (link: HTMLAnchorElement, delayMs: number) => {
    setTile(link);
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

  return { peeking, previewPath, tile, peekProps };
}
