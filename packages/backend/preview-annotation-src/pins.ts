import { PREVIEW_OVERLAY_Z, PREVIEW_PIN } from "@eva/shared/previewOverlay";
import {
  previewPagePathname,
  resolvePreviewAnchor,
  type PreviewAnchorMatch,
  type PreviewCommentAnchor,
} from "@eva/shared/previewComments";
import { userInitials } from "@eva/shared/userInitials";
import { applyTheme, getTheme, onThemeChange } from "./theme";

const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5l10 -10"/></svg>';

function ago(timestamp: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

export interface PinInput {
  id: string;
  anchor: PreviewCommentAnchor;
  label: string;
  pagePath: string;
  messages: number;
  text: string;
  at: number;
  canResolve: boolean;
  working: boolean;
  unread: boolean;
}

interface RevealTarget {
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
const PEEK_WIDTH_PX = 240;
const GAP_PX = 8;
const STACK_GAP_PX = 4;
const PEEK_HIDE_MS = 150;
const MORE =
  '<svg viewBox="0 0 24 24"><path d="M4 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M11 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0M18 12a1 1 0 1 0 2 0a1 1 0 1 0 -2 0"/></svg>';

const STYLES = `
:host { all: initial; position: fixed; inset: 0; z-index: ${PREVIEW_OVERLAY_Z.pins}; pointer-events: none; }
.pin { all: unset; box-sizing: border-box; position: fixed; top: 0; left: 0; display: flex; align-items: center; pointer-events: auto; cursor: pointer; transform-origin: 0 0; transition: transform 120ms ease; }
.pin:hover { transform: var(--at) scale(1.1); }
.pin:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; border-radius: 0 999px 999px 999px; }
.drop { position: relative; z-index: 1; box-sizing: border-box; display: flex; align-items: center; justify-content: center; min-width: ${SIZE_PX}px; height: ${SIZE_PX}px; padding: 0 5px; border: ${PREVIEW_PIN.borderPx}px solid ${PREVIEW_PIN.border}; border-radius: 0 999px 999px 999px; background: ${PREVIEW_PIN.fill}; color: #fff; box-shadow: 0 2px 6px rgb(0 0 0 / 0.25); font: 600 11px/1 var(--font); font-variant-numeric: tabular-nums; }
.avatar { box-sizing: border-box; display: flex; align-items: center; justify-content: center; width: ${AVATAR_PX}px; height: ${AVATAR_PX}px; margin-left: -${AVATAR_OVERLAP_PX}px; padding-left: ${AVATAR_OVERLAP_PX}px; border: 1.5px solid #fff; border-radius: 999px; background: var(--avatar-bg); color: var(--avatar-text); box-shadow: 0 1px 4px rgb(0 0 0 / 0.2); font: 500 9px/1 var(--font); }
.pin.loose .drop { opacity: 0.7; }
.pin.unread .drop { background: var(--primary); }
.pin.unread .drop::before { content: ''; position: absolute; top: -3px; right: -3px; width: 8px; height: 8px; box-sizing: border-box; border: 1.5px solid #fff; border-radius: 999px; background: var(--primary); }
.pin.working .drop::after { content: ''; position: absolute; inset: -8px; background: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke-linecap='round'%3E%3Cpath d='M12 3a9 9 0 1 0 9 9' stroke='%23000' stroke-opacity='.55' stroke-width='4.5'/%3E%3Cpath d='M12 3a9 9 0 1 0 9 9' stroke='%23fff' stroke-width='2.2'/%3E%3C/svg%3E") center / 100% 100% no-repeat; animation: eva-pin-spin 1s linear infinite; }
@keyframes eva-pin-spin { to { transform: rotate(360deg); } }
.pin.pulse { animation: eva-pin-pulse 360ms ease-out 2; }
.ring { position: fixed; top: 0; left: 0; box-sizing: border-box; border: 2px solid var(--primary); border-radius: 6px; pointer-events: none; animation: eva-ring ${RING_MS}ms ease-out forwards; }
@keyframes eva-pin-pulse { 50% { scale: 1.35; } }
@keyframes eva-ring { 0%, 60% { opacity: 1; } 100% { opacity: 0; } }
.peek { position: fixed; z-index: 2; top: 0; left: 0; width: ${PEEK_WIDTH_PX - 16}px; padding: 8px; border-radius: var(--tip-radius); background: var(--popover); color: var(--surface-text); box-shadow: var(--bar-shadow); pointer-events: auto; cursor: pointer; font: 12px/16px var(--font); }
.peek div { display: flex; align-items: center; gap: 6px; }
.peek .avatar { width: 20px; height: 20px; margin: 0; padding: 0; border: 0; box-shadow: none; }
.peek b { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; }
.peek small { margin-right: auto; color: var(--idle-text); }
.peek button { all: unset; display: flex; padding: 5px; border-radius: 6px; color: var(--idle-text); cursor: pointer; }
.peek button:hover { background: var(--hover-bg); color: var(--hover-text); }
.peek svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.peek p { margin: 2px 0 0 26px; max-height: 36px; overflow: hidden; font-size: 13px; line-height: 18px; }
@media (prefers-reduced-motion: reduce) { .pin.working .drop::after { animation: none; } .pin.pulse { animation: none; } .ring { animation: none; } }
`;

function drawPin(button: HTMLButtonElement, pin: PinInput): void {
  button.classList.toggle("working", pin.working);
  button.classList.toggle("unread", pin.unread);
  const drawn = `${pin.messages}|${pin.label}|${pin.unread}`;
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
  const unread = pin.unread ? ", new reply from Eva" : "";
  button.setAttribute("aria-label", `Open comment by ${pin.label}, ${pin.messages} ${noun}${unread}`);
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
 * initials avatar behind its right side. Pins that would cover each other sit side by side. It follows the element through window and inner scrolling, and hides while a
 * scroll area clips the element. `resolvePreviewAnchor` finds the element; when it
 * finds none, the pin stands faded at the saved click point (or is not drawn
 * without one), and `onDetached` reports it so the drawer marks the comment
 * not found. `reveal` (a comment's View) scrolls its element to the middle,
 * rings it and pulses its pin, waiting up to 6 s for the element after a page
 * load; a comment with no element scrolls to its saved point instead.
 * Hovering a pin with a mouse shows a small card (author, time, text, Resolve
 * and Open icons); a click or tap opens the comment's thread beside the pin (`onOpen`).
 */
export function mountPins({
  onOpen,
  onResolve,
  onDetached,
}: {
  onOpen: (id: string, pin: DOMRect) => void;
  onResolve: (id: string) => void;
  onDetached: (ids: string[]) => void;
}): Pins {
  const host = document.createElement("div");
  host.setAttribute("data-eva-annotate-overlay", "1");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = STYLES;
  shadow.appendChild(style);
  const peek = document.createElement("section");
  peek.className = "peek";
  peek.hidden = true;
  shadow.appendChild(peek);
  onThemeChange(() => applyTheme(host, getTheme()));
  let peekId = "";
  let hideTimer = 0;

  function iconButton(svg: string, label: string, onPress: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.innerHTML = svg;
    button.setAttribute("aria-label", label);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      hidePeek();
      onPress();
    });
    return button;
  }

  function hidePeek(): void {
    window.clearTimeout(hideTimer);
    peek.hidden = true;
    peekId = "";
  }

  function hidePeekSoon(): void {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(hidePeek, PEEK_HIDE_MS);
  }

  function showPeek(pin: PinInput, button: HTMLButtonElement): void {
    window.clearTimeout(hideTimer);
    if (peekId !== pin.id) {
      peekId = pin.id;
      const avatar = document.createElement("span");
      avatar.className = "avatar";
      avatar.textContent = userInitials({ fullName: pin.label });
      const name = document.createElement("b");
      name.textContent = pin.label;
      const time = document.createElement("small");
      time.textContent = ago(pin.at);
      const top = document.createElement("div");
      top.append(avatar, name, time);
      if (pin.canResolve) top.append(iconButton(CHECK, "Resolve", () => onResolve(pin.id)));
      top.append(iconButton(MORE, "Open thread", () => onOpen(pin.id, button.getBoundingClientRect())));
      const text = document.createElement("p");
      text.textContent = pin.text;
      peek.replaceChildren(top, text);
    }
    peek.hidden = false;
    const rect = button.getBoundingClientRect();
    const right = rect.right + GAP_PX;
    const left = right + PEEK_WIDTH_PX <= window.innerWidth ? right : Math.max(GAP_PX, rect.left - PEEK_WIDTH_PX - GAP_PX);
    const top = Math.max(GAP_PX, Math.min(rect.top, window.innerHeight - peek.offsetHeight - GAP_PX));
    peek.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
  }

  peek.addEventListener("pointerenter", () => window.clearTimeout(hideTimer));
  peek.addEventListener("pointerleave", hidePeekSoon);
  peek.addEventListener("click", () => {
    const button = buttons.get(peekId);
    const id = peekId;
    hidePeek();
    if (button) onOpen(id, button.getBoundingClientRect());
  });

  let inputs: PinInput[] = [];
  const buttons = new Map<string, HTMLButtonElement>();
  const matches = new Map<string, { match: PreviewAnchorMatch; at: number }>();
  let reported = "";
  let raf = 0;
  let timer = 0;
  let revealing: { target: RevealTarget; since: number } | null = null;

  function cachedMatchFor(pin: PinInput): PreviewAnchorMatch {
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

  function pinTipInViewport(match: PreviewAnchorMatch, button: HTMLButtonElement): { x: number; y: number } | null {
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
    const placed: { x: number; y: number; width: number }[] = [];
    for (const pin of inputs) {
      const button = buttons.get(pin.id);
      if (!button) continue;
      if (previewPagePathname(pin.pagePath) !== here) {
        button.style.display = "none";
        continue;
      }
      const match = cachedMatchFor(pin);
      if (match.kind !== "element") detached.push(pin.id);
      button.classList.toggle("loose", match.kind === "point");
      button.style.display = "";
      const at = pinTipInViewport(match, button);
      if (!at) {
        button.style.display = "none";
        continue;
      }
      const width = button.offsetWidth;
      let x = at.x;
      for (const other of placed) {
        const sameRow = Math.abs(other.y - at.y) < SIZE_PX;
        if (sameRow && x < other.x + other.width + STACK_GAP_PX && x + width > other.x) {
          x = other.x + other.width + STACK_GAP_PX;
        }
      }
      placed.push({ x, y: at.y, width });
      const transform = `translate(${Math.round(x)}px, ${Math.round(at.y)}px)`;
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

  function onScroll(): void {
    if (peekId) hidePeek();
    schedule();
  }

  function start(): void {
    if (timer !== 0) return;
    window.addEventListener("scroll", onScroll, { capture: true, passive: true });
    window.addEventListener("resize", schedule);
    timer = window.setInterval(schedule, RECHECK_MS);
    document.documentElement.appendChild(host);
  }

  function stop(): void {
    if (timer === 0) return;
    window.removeEventListener("scroll", onScroll, { capture: true });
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
      if (peekId && !ids.has(peekId)) hidePeek();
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
        button.className = "pin";
        drawPin(button, pin);
        button.style.display = "none";
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          hidePeek();
          onOpen(pin.id, button.getBoundingClientRect());
        });
        button.addEventListener("pointerenter", (event) => {
          const latest = inputs.find((entry) => entry.id === pin.id);
          if (event.pointerType === "mouse" && latest) showPeek(latest, button);
        });
        button.addEventListener("pointerleave", hidePeekSoon);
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
