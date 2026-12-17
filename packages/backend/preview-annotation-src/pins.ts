import { PREVIEW_OVERLAY_Z, PREVIEW_PIN } from "@eva/shared/previewOverlay";
import {
  previewPagePathname,
  resolvePreviewAnchor,
  type PreviewAnchorMatch,
  type PreviewCommentAnchor,
} from "@eva/shared/previewComments";
import { userInitials } from "@eva/shared/userInitials";
import { applyTheme, getTheme } from "./theme";

export interface PinInput {
  id: string;
  anchor: PreviewCommentAnchor;
  label: string;
  pagePath: string;
  messages: number;
}

export interface RevealTarget {
  id: string;
  anchor: PreviewCommentAnchor;
}

export interface Pins {
  set(pins: PinInput[]): void;
  reveal(target: RevealTarget): void;
}

const SIZE_PX = PREVIEW_PIN.sizePx;
const AVATAR_PX = 22;
const AVATAR_OVERLAP_PX = 6;
const RECHECK_MS = 1_000;
const REVEAL_TIMEOUT_MS = 6_000;
const REVEAL_POINT_AFTER_MS = 1_500;
const RING_MS = 1_600;

const STYLES = `
:host { all: initial; position: fixed; inset: 0; z-index: ${PREVIEW_OVERLAY_Z.pins}; pointer-events: none; }
button { all: unset; box-sizing: border-box; position: fixed; top: 0; left: 0; display: flex; align-items: center; pointer-events: auto; cursor: pointer; transform-origin: 0 0; transition: transform 120ms ease; }
button:hover { transform: var(--at) scale(1.1); }
button:focus-visible { outline: 2px solid var(--active-text); outline-offset: 2px; border-radius: 0 999px 999px 999px; }
.drop { position: relative; z-index: 1; box-sizing: border-box; display: flex; align-items: center; justify-content: center; min-width: ${SIZE_PX}px; height: ${SIZE_PX}px; padding: 0 5px; border: ${PREVIEW_PIN.borderPx}px solid ${PREVIEW_PIN.border}; border-radius: 0 999px 999px 999px; background: ${PREVIEW_PIN.fill}; color: #fff; box-shadow: 0 2px 6px rgb(0 0 0 / 0.25); font: 600 11px/1 var(--font); font-variant-numeric: tabular-nums; }
.avatar { box-sizing: border-box; display: flex; align-items: center; justify-content: center; width: ${AVATAR_PX}px; height: ${AVATAR_PX}px; margin-left: -${AVATAR_OVERLAP_PX}px; padding-left: ${AVATAR_OVERLAP_PX}px; border: 1.5px solid #fff; border-radius: 999px; background: var(--avatar-bg); color: var(--avatar-text); box-shadow: 0 1px 4px rgb(0 0 0 / 0.2); font: 500 9px/1 var(--font); }
button.loose .drop { opacity: 0.7; }
button.pulse { animation: eva-pin-pulse 360ms ease-out 2; }
.ring { position: fixed; top: 0; left: 0; box-sizing: border-box; border: 2px solid var(--primary); border-radius: 6px; pointer-events: none; animation: eva-ring ${RING_MS}ms ease-out forwards; }
@keyframes eva-pin-pulse { 50% { scale: 1.35; } }
@keyframes eva-ring { 0%, 60% { opacity: 1; } 100% { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { button.pulse { animation: none; } .ring { animation: none; } }
`;

function drawPin(button: HTMLButtonElement, pin: PinInput): void {
  const drawn = `${pin.messages}|${pin.label}`;
  if (button.dataset.drawn === drawn) return;
  button.dataset.drawn = drawn;
  const count = pin.messages > 99 ? "99+" : String(pin.messages);
  const noun = pin.messages === 1 ? "message" : "messages";
  const drop = document.createElement("span");
  drop.className = "drop";
  drop.textContent = count;
  const avatar = document.createElement("span");
  avatar.className = "avatar";
  avatar.textContent = userInitials({ fullName: pin.label });
  button.replaceChildren(drop, avatar);
  button.title = `${pin.label} · ${pin.messages} ${noun}`;
  button.setAttribute("aria-label", `Open comment by ${pin.label}, ${pin.messages} ${noun}`);
}

function visibleRect(element: Element): DOMRect | null {
  const rect = element.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return null;
  let top = Math.max(rect.top, 0);
  let left = Math.max(rect.left, 0);
  let bottom = Math.min(rect.bottom, window.innerHeight);
  let right = Math.min(rect.right, window.innerWidth);
  for (
    let parent = element.parentElement;
    parent && parent !== document.body && parent !== document.documentElement;
    parent = parent.parentElement
  ) {
    const style = window.getComputedStyle(parent);
    if (style.overflowX === "visible" && style.overflowY === "visible") continue;
    const clip = parent.getBoundingClientRect();
    top = Math.max(top, clip.top);
    left = Math.max(left, clip.left);
    bottom = Math.min(bottom, clip.bottom);
    right = Math.min(right, clip.right);
  }
  return bottom > top && right > left ? rect : null;
}

function contentRight(element: Element, rect: DOMRect): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  const content = range.getBoundingClientRect();
  return content.width === 0 ? rect.right : Math.min(content.right, rect.right);
}

/**
 * Comment pins on the live page, for the comments on the current path. Each pin is a teardrop whose
 * point marks the top-right corner of its element's content, not its box: a full-width block's box
 * edge sits under the comments drawer. It shows the thread's message count, with the author's
 * initials avatar behind its right side. It follows the element through window and inner scrolling, and hides while a
 * scroll area clips the element. `resolvePreviewAnchor` finds the element; when it
 * finds none, the pin stands faded at the saved click point (or is not drawn
 * without one), and `onDetached` reports it so the drawer marks the comment
 * not found. `reveal` (a comment's View) scrolls its element to the middle,
 * rings it and pulses its pin, waiting up to 6 s for the element after a page
 * load; a comment with no element scrolls to its saved point instead.
 */
export function mountPins({
  onOpen,
  onDetached,
}: {
  onOpen: (id: string) => void;
  onDetached: (ids: string[]) => void;
}): Pins {
  const host = document.createElement("div");
  host.setAttribute("data-eva-annotate-overlay", "1");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = STYLES;
  shadow.appendChild(style);

  let inputs: PinInput[] = [];
  const buttons = new Map<string, HTMLButtonElement>();
  const matches = new Map<string, { match: PreviewAnchorMatch; at: number }>();
  let reported = "";
  let raf = 0;
  let timer = 0;
  let revealing: { target: RevealTarget; since: number } | null = null;

  /** The pin's match, resolved again once a second (the text search walks the page) or when its element leaves the page. */
  function matchFor(pin: PinInput): PreviewAnchorMatch {
    const cached = matches.get(pin.id);
    if (
      cached &&
      Date.now() - cached.at < RECHECK_MS &&
      (cached.match.kind !== "element" || cached.match.element.isConnected)
    ) {
      return cached.match;
    }
    const match = resolvePreviewAnchor(pin.anchor, document);
    matches.set(pin.id, { match, at: Date.now() });
    return match;
  }

  function highlight(id: string, match: Exclude<PreviewAnchorMatch, { kind: "missing" }>): void {
    if (match.kind === "point") {
      window.scrollTo(match.point.x - window.innerWidth / 2, match.point.y - window.innerHeight / 2);
    } else {
      match.element.scrollIntoView({ block: "center", inline: "nearest" });
    }
    window.requestAnimationFrame(() => {
      if (match.kind === "element") {
        const rect = match.element.getBoundingClientRect();
        const ring = document.createElement("div");
        ring.className = "ring";
        ring.style.transform = `translate(${Math.round(rect.left) - 3}px, ${Math.round(rect.top) - 3}px)`;
        ring.style.width = `${Math.round(rect.width) + 6}px`;
        ring.style.height = `${Math.round(rect.height) + 6}px`;
        shadow.appendChild(ring);
        window.setTimeout(() => ring.remove(), RING_MS);
      }
      const button = buttons.get(id);
      if (!button) return;
      button.classList.remove("pulse");
      void button.offsetWidth;
      button.classList.add("pulse");
    });
  }

  /**
   * An element is revealed as soon as it shows. The saved point waits 1.5 s
   * first, so a page still loading after navigation can draw the element; a
   * comment already placed at its point on this page skips the wait.
   */
  function tryReveal(): void {
    if (!revealing) return;
    const { target, since } = revealing;
    const waited = Date.now() - since;
    if (waited > REVEAL_TIMEOUT_MS) {
      revealing = null;
      if (inputs.length === 0) stop();
      return;
    }
    const match = resolvePreviewAnchor(target.anchor, document);
    if (match.kind === "element" || (match.kind === "point" && waited >= REVEAL_POINT_AFTER_MS)) {
      revealing = null;
      highlight(target.id, match);
    }
  }

  /** Where the pin's tip goes in the viewport, or null while it is out of view. */
  function spot(match: PreviewAnchorMatch, button: HTMLButtonElement): { x: number; y: number } | null {
    if (match.kind === "missing") return null;
    if (match.kind === "point") {
      const x = match.point.x - window.scrollX;
      const y = match.point.y - window.scrollY;
      if (x < 0 || y < 0 || x > window.innerWidth || y > window.innerHeight) return null;
      return { x: Math.min(x, window.innerWidth - button.offsetWidth), y };
    }
    const rect = visibleRect(match.element);
    if (!rect) return null;
    return {
      x: Math.min(Math.max(contentRight(match.element, rect), 0), window.innerWidth - button.offsetWidth),
      y: Math.max(rect.top, 0),
    };
  }

  function place(): void {
    raf = 0;
    tryReveal();
    const detached: string[] = [];
    const here = previewPagePathname(window.location.pathname);
    for (const pin of inputs) {
      const button = buttons.get(pin.id);
      if (!button) continue;
      if (previewPagePathname(pin.pagePath) !== here) {
        button.style.display = "none";
        continue;
      }
      const match = matchFor(pin);
      if (match.kind !== "element") detached.push(pin.id);
      button.classList.toggle("loose", match.kind === "point");
      button.style.display = "";
      const at = spot(match, button);
      if (!at) {
        button.style.display = "none";
        continue;
      }
      const transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
      button.style.setProperty("--at", transform);
      button.style.transform = transform;
    }
    const key = detached.join(",");
    if (key !== reported) {
      reported = key;
      onDetached(detached);
    }
  }

  function schedule(): void {
    if (raf === 0) raf = window.requestAnimationFrame(place);
  }

  function start(): void {
    if (timer !== 0) return;
    window.addEventListener("scroll", schedule, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    timer = window.setInterval(schedule, RECHECK_MS);
    document.documentElement.appendChild(host);
  }

  function stop(): void {
    if (timer === 0) return;
    window.removeEventListener("scroll", schedule, { capture: true });
    window.removeEventListener("resize", schedule);
    window.clearInterval(timer);
    timer = 0;
    host.remove();
  }

  return {
    set(next) {
      inputs = next;
      applyTheme(host, getTheme());
      const ids = new Set(next.map((pin) => pin.id));
      for (const [id, button] of buttons) {
        if (ids.has(id)) continue;
        button.remove();
        buttons.delete(id);
        matches.delete(id);
      }
      for (const pin of next) {
        const drawn = buttons.get(pin.id);
        if (drawn) {
          drawPin(drawn, pin);
          continue;
        }
        const button = document.createElement("button");
        button.type = "button";
        drawPin(button, pin);
        button.style.display = "none";
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpen(pin.id);
        });
        buttons.set(pin.id, button);
        shadow.appendChild(button);
      }
      if (next.length === 0 && !revealing) {
        stop();
        if (reported !== "") {
          reported = "";
          onDetached([]);
        }
        return;
      }
      start();
      schedule();
    },
    reveal(target) {
      const placed = matches.get(target.id)?.match.kind;
      const now = Date.now();
      revealing = {
        target,
        since: placed === "point" ? now - REVEAL_POINT_AFTER_MS : now,
      };
      applyTheme(host, getTheme());
      start();
      schedule();
    },
  };
}
