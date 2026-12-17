import {
  previewPagePathname,
  previewPinMatches,
} from "@eva/shared/previewComments";
import { applyTheme, getTheme } from "./theme";

export interface PinInput {
  id: string;
  selector: string;
  text: string | undefined;
  label: string;
  pagePath: string;
}

export interface Pins {
  set(pins: PinInput[]): void;
}

const SIZE_PX = 24;
const RECHECK_MS = 1_000;

const STYLES = `
:host { all: initial; position: fixed; inset: 0; z-index: 2147483645; pointer-events: none; }
button { all: unset; box-sizing: border-box; position: fixed; top: 0; left: 0; display: flex; align-items: center; justify-content: center; width: ${SIZE_PX}px; height: ${SIZE_PX}px; border-radius: 999px 999px 999px 4px; background: var(--primary); color: var(--primary-text); box-shadow: var(--tip-shadow); font: 600 11px/1 var(--font); pointer-events: auto; cursor: pointer; transition: transform 120ms ease; }
button:hover { transform: var(--at) scale(1.1); }
button:focus-visible { outline: 2px solid var(--active-text); outline-offset: 1px; }
`;

function initialOf(label: string): string {
  return (label.trim()[0] ?? "?").toUpperCase();
}

function findElement(selector: string): Element | null {
  try {
    return document.querySelector(selector);
  } catch {
    return null;
  }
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

/**
 * The right edge of what the element shows. A block element spans its whole
 * row, so its box edge sits at the page edge, under the comments drawer; the
 * edge of its content sits next to the text or image the comment is about.
 */
function contentRight(element: Element, rect: DOMRect): number {
  const range = document.createRange();
  range.selectNodeContents(element);
  const content = range.getBoundingClientRect();
  return content.width === 0 ? rect.right : Math.min(content.right, rect.right);
}

/**
 * Comment pins on the live page, for the comments on the current path. Each pin sits on the top-right
 * corner of its element's content, follows it through window and inner scrolling, and hides while a
 * scroll area clips the element. A pin whose element is gone or whose text
 * changed is detached: it is not drawn, and `onDetached` reports it so the
 * comment can show its screenshot instead.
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
  const found = new Map<string, Element>();
  let reported = "";
  let raf = 0;
  let timer = 0;

  function elementFor(pin: PinInput): Element | null {
    const cached = found.get(pin.id);
    if (cached?.isConnected) return cached;
    const element = findElement(pin.selector);
    if (element) found.set(pin.id, element);
    else found.delete(pin.id);
    return element;
  }

  function place(): void {
    raf = 0;
    const detached: string[] = [];
    const here = previewPagePathname(window.location.pathname);
    for (const pin of inputs) {
      const button = buttons.get(pin.id);
      if (!button) continue;
      if (previewPagePathname(pin.pagePath) !== here) {
        button.style.display = "none";
        continue;
      }
      const element = elementFor(pin);
      if (!element || !previewPinMatches(element.textContent ?? "", pin.text)) {
        detached.push(pin.id);
        button.style.display = "none";
        continue;
      }
      const rect = visibleRect(element);
      if (!rect) {
        button.style.display = "none";
        continue;
      }
      const x = Math.min(
        Math.max(contentRight(element, rect) - SIZE_PX / 2, 0),
        window.innerWidth - SIZE_PX,
      );
      const y = Math.max(rect.top - SIZE_PX / 2, 0);
      const at = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
      button.style.setProperty("--at", at);
      button.style.transform = at;
      button.style.display = "";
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
        found.delete(id);
      }
      for (const pin of next) {
        if (buttons.has(pin.id)) continue;
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = initialOf(pin.label);
        button.title = `Comment by ${pin.label}`;
        button.setAttribute("aria-label", `Open comment by ${pin.label}`);
        button.style.display = "none";
        button.addEventListener("click", (event) => {
          event.preventDefault();
          event.stopPropagation();
          onOpen(pin.id);
        });
        buttons.set(pin.id, button);
        shadow.appendChild(button);
      }
      if (next.length === 0) {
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
  };
}
