/**
 * The direct-link drawer's image viewer: the look of the kit `ImageLightbox`
 * that Eva's chat uses (dark panel, round arrows, "n / N" count, Open link),
 * drawn in the drawer's shadow root because a direct link has no Eva page to
 * host the real one. Arrow keys step and wrap; Esc, the close button or a
 * click on the backdrop closes it.
 */

export const LIGHTBOX_STYLES = `
.lightbox { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: rgb(0 0 0 / 0.5); animation: lightbox-in 150ms ease-out both; }
@keyframes lightbox-in { from { opacity: 0; } }
@media (prefers-reduced-motion: reduce) { .lightbox { animation: none; } }
.lightbox .panel { position: relative; display: flex; align-items: center; justify-content: center; width: 96vw; height: 92dvh; overflow: hidden; border-radius: var(--tip-radius); background: rgb(0 0 0 / 0.9); }
.lightbox img { max-width: 100%; max-height: 100%; object-fit: contain; user-select: none; }
.lightbox button, .lightbox a { all: unset; box-sizing: border-box; position: absolute; display: inline-flex; align-items: center; gap: 4px; cursor: pointer; color: rgb(255 255 255 / 0.8); font-size: 12px; line-height: 16px; }
.lightbox button:hover, .lightbox a:hover { color: #fff; }
.lightbox .step { top: 50%; padding: 8px; transform: translateY(-50%); border: 1px solid rgb(255 255 255 / 0.2); border-radius: 999px; background: rgb(0 0 0 / 0.5); color: #fff; }
.lightbox .step:hover { background: rgb(0 0 0 / 0.7); }
.lightbox .prev { left: 12px; }
.lightbox .next { right: 12px; }
.lightbox .count { position: absolute; bottom: 12px; left: 50%; transform: translateX(-50%); padding: 4px 12px; border-radius: 999px; background: rgb(0 0 0 / 0.6); color: #fff; font-size: 12px; line-height: 16px; font-variant-numeric: tabular-nums; }
.lightbox .open { top: 12px; right: 48px; padding: 4px 8px; border-radius: 6px; background: rgb(0 0 0 / 0.6); }
.lightbox .shut { top: 12px; right: 12px; padding: 4px; border-radius: 6px; }
.lightbox button:focus-visible, .lightbox a:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
`;

const LEFT = '<svg viewBox="0 0 24 24"><path d="M15 6l-6 6l6 6"/></svg>';
const RIGHT = '<svg viewBox="0 0 24 24"><path d="M9 6l6 6l-6 6"/></svg>';
const EXTERNAL =
  '<svg viewBox="0 0 24 24"><path d="M12 6h-6a2 2 0 0 0 -2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2 -2v-6"/><path d="M11 13l9 -9"/><path d="M15 4h5v5"/></svg>';
const CLOSE = '<svg viewBox="0 0 24 24"><path d="M18 6l-12 12"/><path d="M6 6l12 12"/></svg>';

function button(className: string, label: string, svg: string): HTMLButtonElement {
  const node = document.createElement("button");
  node.type = "button";
  node.className = className;
  node.setAttribute("aria-label", label);
  node.innerHTML = svg;
  return node;
}

/** Opens the viewer at `index` of `urls`, inside `root` (the drawer's shadow root). */
export function openImageLightbox(root: ShadowRoot, urls: readonly string[], index: number): void {
  if (urls.length === 0) return;
  const returnFocus = root.activeElement;
  let current = Math.min(Math.max(index, 0), urls.length - 1);
  const overlay = document.createElement("div");
  overlay.className = "lightbox";
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Image");
  const panel = document.createElement("div");
  panel.className = "panel";
  const image = document.createElement("img");
  image.alt = "Attached image";
  const open = document.createElement("a");
  open.className = "open";
  open.target = "_blank";
  open.rel = "noreferrer";
  open.innerHTML = EXTERNAL;
  open.append(document.createTextNode("Open"));
  const shut = button("shut", "Close", CLOSE);
  const count = document.createElement("span");
  count.className = "count";
  panel.append(image, open, shut);
  if (urls.length > 1) {
    const prev = button("step prev", "Previous image", LEFT);
    const next = button("step next", "Next image", RIGHT);
    prev.addEventListener("click", () => step(-1));
    next.addEventListener("click", () => step(1));
    panel.append(prev, next, count);
  }
  overlay.appendChild(panel);

  function show(): void {
    const url = urls[current] ?? "";
    image.src = url;
    open.href = url;
    count.textContent = `${current + 1} / ${urls.length}`;
  }
  function step(delta: number): void {
    current = (current + delta + urls.length) % urls.length;
    show();
  }
  function close(): void {
    overlay.remove();
    if (returnFocus instanceof HTMLElement) returnFocus.focus();
  }

  shut.addEventListener("click", close);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) close();
  });
  overlay.addEventListener("keydown", (event) => {
    if (event.key === "Escape") close();
    else if (event.key === "ArrowLeft" && urls.length > 1) step(-1);
    else if (event.key === "ArrowRight" && urls.length > 1) step(1);
    else return;
    event.preventDefault();
    event.stopPropagation();
  });
  show();
  root.appendChild(overlay);
  shut.focus();
}
