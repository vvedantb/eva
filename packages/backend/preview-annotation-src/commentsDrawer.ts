import {
  listComments,
  listThread,
  sendReply,
  setCommentResolved,
  uploadAttachment,
  type EvaAttachment,
  type EvaComment,
  type EvaSession,
} from "./evaApi";
import {
  PREVIEW_COMMENTS_COPY,
  previewAuthorInitials,
  previewCommentTextParts,
  previewThreadStep,
  type PreviewCommentsView,
} from "@eva/shared/previewComments";
import {
  isImageContentType,
  labelForAttachment,
  previewCommentImages,
} from "@eva/shared/attachmentLabels";
import { EVA_STAR_PATH, EVA_STAR_VIEWBOX } from "@eva/shared/evaMark";
import {
  clampPreviewCommentsDrawerHeight,
  clampPreviewCommentsDrawerWidth,
  PREVIEW_COMMENTS_DRAWER,
  PREVIEW_OVERLAY_Z,
  storedPreviewCommentsDrawerHeight,
} from "@eva/shared/previewOverlay";
import type { PickerItem } from "@eva/shared/mentionPicker";
import { applyTheme, getTheme, SCROLLBAR_CSS } from "./theme";
import { MENTION_CSS, mentionList } from "./mentionList";
import { LIGHTBOX_STYLES, openImageLightbox } from "./lightbox";
import { attachmentTray, TRAY_CSS } from "./attachmentTray";

export interface CommentsDrawer {
  setDetached(ids: string[]): void;
  focusComment(id: string): void;
  refresh(): void;
  close(): void;
}

export type DrawerScope = "page" | "all";

const POLL_MS = 3_000;
const REOPEN_KEY = "eva-preview-comments-reopen";
const REVEAL_KEY = "eva-preview-comments-reveal";
const INSET_PX = PREVIEW_COMMENTS_DRAWER.insetPx;
const RESIZE_KEY_STEP_PX = 16;

const STYLES = `${SCROLLBAR_CSS}${TRAY_CSS}${MENTION_CSS}
:host { all: initial; position: fixed; z-index: ${PREVIEW_OVERLAY_Z.drawer}; top: ${INSET_PX}px; right: ${INSET_PX}px; height: var(--drawer-height); font: 16px/24px var(--font); letter-spacing: -0.02em; }
.drawer { box-sizing: border-box; display: flex; flex-direction: column; width: var(--drawer-width); height: 100%; overflow: hidden; border-radius: var(--tip-radius); background: var(--field); color: var(--surface-text); box-shadow: var(--bar-shadow); opacity: 0; transform: scale(0.98); transition: opacity 160ms ease-out, transform 160ms cubic-bezier(0.2, 0.9, 0.3, 1); }
.drawer.in { opacity: 1; transform: none; }
.resize { position: absolute; top: 0; bottom: 0; left: -6px; width: 12px; cursor: ew-resize; touch-action: none; outline: none; }
.resize::after { content: ""; position: absolute; top: 0; bottom: 0; left: 5.5px; width: 1px; transition: background-color 150ms; }
.resize.y { top: auto; bottom: -6px; left: 0; right: 0; width: auto; height: 12px; cursor: ns-resize; }
.resize.y::after { top: 5.5px; bottom: auto; left: 0; right: 0; width: auto; height: 1px; }
.resize:hover::after, .resize:focus-visible::after { background: color-mix(in oklab, var(--primary) 50%, transparent); }
.resize.active::after { background: var(--primary); transition: none; }
:host(.pop) { height: auto; }
:host(.pop) .drawer { height: auto; max-height: min(${PREVIEW_COMMENTS_DRAWER.popoverMaxHeightPx}px, var(--drawer-height)); }
:host(.pop) .resize, :host(.pop) .back, :host(.pop) .filters, :host(.pop) .actions > :not(:last-child) { display: none; }
.head { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 8px 12px 4px; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: 0; }
.filters { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; padding: 0 12px 6px; }
.seg { box-sizing: border-box; display: inline-flex; align-items: center; height: 32px; padding: 4px; border-radius: var(--tip-radius); background: var(--tab-track); color: var(--idle-text); }
.seg button { gap: 0; height: 24px; padding: 0 10px; border-radius: 16px; font-size: 12px; line-height: 16px; font-weight: 500; letter-spacing: 0.005em; color: var(--idle-text); }
.seg button[aria-pressed="true"] { background: var(--tab-pill); color: var(--surface-text); }
.list { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.group { display: flex; flex-direction: column; gap: 8px; }
.group h3 button { all: unset; max-width: 100%; overflow: hidden; text-overflow: ellipsis; cursor: pointer; text-underline-offset: 2px; }
.group h3 button:hover { background: none; color: var(--surface-text); text-decoration: underline; }
.group h3 { margin: 0; padding: 0 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 400 11px/16px Menlo, ui-monospace, SFMono-Regular, monospace; letter-spacing: 0.01em; color: var(--idle-text); }
.empty { margin: 0; padding: 24px 12px; text-align: center; font-size: 14px; line-height: 20px; color: var(--idle-text); }
.item { padding: 10px; border-radius: var(--tip-radius); background: var(--disc); box-shadow: var(--tip-shadow); opacity: 1; }
.item.enter { animation: enter 200ms ease-out both; }
.item.done { opacity: 0.7; }
@keyframes enter { from { opacity: 0; transform: translateY(4px); } }
.meta { display: flex; align-items: center; gap: 6px; margin-bottom: 6px; font-size: 11px; line-height: 16px; letter-spacing: 0.01em; color: var(--idle-text); }
.time { margin-left: auto; flex: none; font-variant-numeric: tabular-nums; }
.feedback { margin: 0; font-size: 14px; line-height: 20px; letter-spacing: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.reply { margin-top: 8px; padding: 6px 8px; border-radius: 10px; background: var(--muted); font-size: 12px; line-height: 16px; letter-spacing: 0.005em; color: var(--idle-text); }
.reply b { display: block; margin-bottom: 2px; font-weight: 500; color: var(--surface-text); }
.reply p { margin: 0; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; overflow-wrap: anywhere; }
.working { display: flex; align-items: center; gap: 6px; }
.working i { width: 6px; height: 6px; border-radius: 999px; background: var(--primary); animation: pulse 2s cubic-bezier(0.4, 0, 0.6, 1) infinite; }
@keyframes pulse { 50% { opacity: 0.5; } }
.queued { margin: 8px 0 0; padding: 6px 8px; border-radius: 10px; background: var(--muted); font-size: 12px; line-height: 16px; letter-spacing: 0.005em; color: var(--warning); }
.note { margin: 8px 0 0; font-size: 11px; line-height: 16px; letter-spacing: 0.01em; color: var(--idle-text); }
.row { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; margin-top: 8px; }
.row button.secondary { margin-left: auto; }
button { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px; height: 28px; padding: 0 8px; border-radius: 999px; cursor: pointer; font-size: 12px; line-height: 16px; font-weight: 600; letter-spacing: -0.01em; white-space: nowrap; color: var(--idle-text); transition: transform 120ms ease; }
button:hover { background: var(--hover-bg); color: var(--hover-text); }
button:active { transform: scale(0.96); }
button:focus-visible { outline: 2px solid var(--active-text); outline-offset: 1px; }
button.secondary { background: var(--active-bg); color: var(--secondary-text); }
button.secondary:hover { opacity: 0.9; }
button:disabled { opacity: 0.45; cursor: default; pointer-events: none; }
button.icon { width: 24px; height: 24px; padding: 0; }
.actions { display: flex; align-items: center; gap: 4px; }
.author { flex: none; font-weight: 500; color: var(--surface-text); }
.thread-head { display: flex; align-items: center; gap: 4px; padding: 8px 12px 4px; }
.thread-head .actions { margin-left: auto; }
button.back { gap: 6px; margin-left: -6px; padding: 0 6px; font-size: 14px; line-height: 20px; font-weight: 500; letter-spacing: 0; color: var(--surface-text); }
.thread-body { flex: 1; overflow-y: auto; padding: 12px; display: flex; flex-direction: column; gap: 12px; }
.who { display: flex; align-items: center; gap: 8px; min-width: 0; font-size: 11px; line-height: 16px; letter-spacing: 0.01em; color: var(--idle-text); }
.who .name { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 500; color: var(--surface-text); }
.who .when { flex: none; font-variant-numeric: tabular-nums; }
.avatar { box-sizing: border-box; flex: none; display: flex; align-items: center; justify-content: center; width: 20px; height: 20px; border-radius: 999px; background: var(--avatar-bg); color: var(--avatar-text); font-size: 10px; line-height: 1; font-weight: 500; letter-spacing: 0; user-select: none; }
.avatar svg { width: 16px; height: 16px; stroke: none; }
.text { margin: 6px 0 0; font-size: 14px; line-height: 20px; letter-spacing: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
.post .text { margin-top: 4px; padding-left: 28px; }
.mention { display: inline-flex; align-items: center; padding: 2px 8px; border-radius: 999px; background: var(--active-bg); color: var(--surface-text); font-size: 12px; line-height: 16px; font-weight: 500; letter-spacing: 0.005em; }
.page { box-sizing: border-box; display: flex; align-items: center; gap: 8px; width: 100%; margin-top: 8px; padding: 6px 8px; border-radius: 10px; background: var(--muted); color: var(--surface-text); }
button.page { height: auto; justify-content: flex-start; font-weight: 400; letter-spacing: 0; white-space: normal; text-align: left; }
button.page:hover { background: var(--hover-bg); color: var(--surface-text); }
button.page:active { transform: none; }
.page svg { color: var(--idle-text); }
.page span { display: flex; flex-direction: column; min-width: 0; }
.page b, .page small { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.page b { font-size: 12px; line-height: 16px; font-weight: 500; }
.page small { font: 400 11px/16px Menlo, ui-monospace, SFMono-Regular, monospace; letter-spacing: 0.01em; color: var(--idle-text); }
.post .working { margin-top: 4px; padding-left: 28px; font-size: 12px; line-height: 16px; color: var(--idle-text); }
.root-actions { display: flex; margin: 6px 0 0 -8px; }
.footer { padding: 0 12px 12px; }
.compose { position: relative; padding: 8px 12px; border-radius: var(--tip-radius); background: var(--disc); }
.compose .line { display: flex; align-items: center; gap: 6px; }
.compose textarea { all: unset; box-sizing: border-box; flex: 1; min-width: 0; min-height: 20px; max-height: 120px; font-size: 14px; line-height: 20px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--surface-text); }
.compose textarea::placeholder { color: var(--idle-text); }
.item.focus { animation: nudge 300ms ease-out; }
@keyframes nudge { 50% { transform: scale(1.02); } }
@media (prefers-reduced-motion: reduce) { .item.focus { animation: none; } }
.detached { margin: 8px 0 0; font-size: 11px; line-height: 16px; letter-spacing: 0.01em; color: var(--warning); }
.thumbs { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 8px; }
.post .thumbs { padding-left: 28px; }
.thumbs .thumb { width: 96px; height: 96px; padding: 0; overflow: hidden; border: 1px solid var(--border); border-radius: var(--tip-radius); background: var(--muted); }
.thumbs .thumb img { width: 100%; height: 100%; object-fit: cover; }
.thumbs .thumb:hover { background: var(--muted); opacity: 0.9; }
.thumbs a { max-width: 224px; padding: 6px 10px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; border: 1px solid var(--border); border-radius: var(--tip-radius); background: var(--muted); color: var(--surface-text); font-size: 12px; line-height: 16px; text-decoration: none; }
.error { margin: 0; font-size: 11px; line-height: 16px; color: var(--destructive); }
svg { width: 14px; height: 14px; flex: none; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
${LIGHTBOX_STYLES}`;

export const CHECK = '<svg viewBox="0 0 24 24"><path d="M5 12l5 5l10 -10"/></svg>';
const UNDO =
  '<svg viewBox="0 0 24 24"><path d="M9 14l-4 -4l4 -4"/><path d="M5 10h11a4 4 0 1 1 0 8h-1"/></svg>';
const CLICK =
  '<svg viewBox="0 0 24 24"><path d="M3 12l3 0"/><path d="M12 3l0 3"/><path d="M7.8 7.8l-2.2 -2.2"/><path d="M16.2 7.8l2.2 -2.2"/><path d="M7.8 16.2l-2.2 2.2"/><path d="M12 12l9 3l-4 2l-2 4l-3 -9"/></svg>';
const REPLY =
  '<svg viewBox="0 0 24 24"><path d="M18 4a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-5l-5 3v-3h-2a3 3 0 0 1 -3 -3v-8a3 3 0 0 1 3 -3h12"/><path d="M11 8l-3 3l3 3"/><path d="M16 11h-8"/></svg>';
const SEND =
  '<svg viewBox="0 0 24 24"><path d="M12 5l0 14"/><path d="M18 11l-6 -6"/><path d="M6 11l6 -6"/></svg>';
const BACK =
  '<svg viewBox="0 0 24 24"><path d="M5 12l14 0"/><path d="M5 12l6 6"/><path d="M5 12l6 -6"/></svg>';
const CHEVRON_UP = '<svg viewBox="0 0 24 24"><path d="M6 15l6 -6l6 6"/></svg>';
const CHEVRON_DOWN = '<svg viewBox="0 0 24 24"><path d="M6 9l6 6l6 -6"/></svg>';
const CLOSE =
  '<svg viewBox="0 0 24 24"><path d="M18 6l-12 12"/><path d="M6 6l12 12"/></svg>';
const WORLD =
  '<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 18 0a9 9 0 0 0 -18 0"/><path d="M3.6 9h16.8"/><path d="M3.6 15h16.8"/><path d="M11.5 3a17 17 0 0 0 0 18"/><path d="M12.5 3a17 17 0 0 1 0 18"/></svg>';
const EVA = `<svg viewBox="${EVA_STAR_VIEWBOX}" aria-hidden="true"><path d="${EVA_STAR_PATH}" fill="currentColor"/></svg>`;
const ARROW_UP_RIGHT =
  '<svg viewBox="0 0 24 24"><path d="M17 7l-10 10"/><path d="M8 7l9 0l0 9"/></svg>';

export function ago(timestamp: number): string {
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  if (seconds < 60) return "now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d`;
}

function pathOnly(path: string): string {
  const pathname = path.split(/[?#]/)[0] ?? "/";
  return pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
}

/**
 * What a page link saved before the page loaded, read once: the drawer scope
 * to reopen, and the comment a View should reveal on the new page.
 */
export function takeReopen(): { scope: DrawerScope; reveal: string | null } | null {
  try {
    const scope = window.sessionStorage.getItem(REOPEN_KEY);
    const reveal = window.sessionStorage.getItem(REVEAL_KEY);
    window.sessionStorage.removeItem(REOPEN_KEY);
    window.sessionStorage.removeItem(REVEAL_KEY);
    return scope === "page" || scope === "all" ? { scope, reveal } : null;
  } catch {
    return null;
  }
}

function openPage(path: string, scope: DrawerScope, reveal?: string): void {
  try {
    window.sessionStorage.setItem(REOPEN_KEY, scope);
    if (reveal) window.sessionStorage.setItem(REVEAL_KEY, reveal);
  } catch {
  }
  window.location.assign(path);
}

function readStored(key: string, fallback: number): number {
  try {
    const stored = Number(window.localStorage.getItem(key));
    return stored > 0 ? stored : fallback;
  } catch {
    return fallback;
  }
}

function writeStored(key: string, px: number): void {
  try {
    window.localStorage.setItem(key, String(px));
  } catch {
  }
}

function resizeHandle(
  vertical: boolean,
  label: string,
  size: () => number,
  set: (px: number, persist: boolean) => void,
): HTMLDivElement {
  const handle = el("div", vertical ? "resize" : "resize y");
  handle.setAttribute("role", "separator");
  handle.setAttribute("aria-orientation", vertical ? "vertical" : "horizontal");
  handle.setAttribute("aria-label", label);
  handle.tabIndex = 0;
  const along = (event: PointerEvent): number => (vertical ? -event.clientX : event.clientY);
  let start: { pointerId: number; at: number; size: number } | null = null;
  handle.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    start = { pointerId: event.pointerId, at: along(event), size: size() };
    handle.setPointerCapture(event.pointerId);
    handle.classList.add("active");
  });
  handle.addEventListener("pointermove", (event) => {
    if (start && event.pointerId === start.pointerId) set(start.size + along(event) - start.at, false);
  });
  const end = (event: PointerEvent): void => {
    if (!start || event.pointerId !== start.pointerId) return;
    start = null;
    handle.classList.remove("active");
    set(size(), true);
  };
  handle.addEventListener("pointerup", end);
  handle.addEventListener("pointercancel", end);
  handle.addEventListener("keydown", (event) => {
    const step =
      event.key === (vertical ? "ArrowLeft" : "ArrowDown")
        ? RESIZE_KEY_STEP_PX
        : event.key === (vertical ? "ArrowRight" : "ArrowUp")
          ? -RESIZE_KEY_STEP_PX
          : 0;
    if (step === 0) return;
    event.preventDefault();
    set(size() + step, true);
  });
  return handle;
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * The comments drawer, docked at the right of the page. With `at` (a pin's
 * box) it opens instead as a popover beside that pin: the thread only, no
 * Back, thread steps, filters or resize; Escape or a click outside closes it.
 */
export function openCommentsDrawer({
  session,
  people,
  at,
  scope: initialScope,
  onClose,
  onCount,
  onSelectElement,
  onComments,
  onReveal,
  onWidth,
  selectShortcutLabel,
}: {
  session: EvaSession;
  people: Promise<PickerItem[]>;
  at: DOMRect | null;
  scope: DrawerScope;
  onClose: () => void;
  onCount: (count: number) => void;
  onComments: (comments: EvaComment[]) => void;
  onReveal: (comment: EvaComment) => void;
  onSelectElement: () => void;
  onWidth: (widthPx: number) => void;
  selectShortcutLabel: string;
}): CommentsDrawer {
  const host = document.createElement("div");
  host.setAttribute("data-eva-annotate-overlay", "1");
  applyTheme(host, getTheme());
  if (at) host.className = "pop";
  let wantedWidth = at
    ? PREVIEW_COMMENTS_DRAWER.popoverPx
    : readStored(PREVIEW_COMMENTS_DRAWER.storageKey, PREVIEW_COMMENTS_DRAWER.defaultPx);
  let wantedHeight = at ? 0 : readStored(PREVIEW_COMMENTS_DRAWER.heightStorageKey, 0);
  let width = 0;
  let height = 0;
  const drawer = el("div", "drawer");
  const place = (): void => {
    if (!at) return;
    const right = at.right + INSET_PX;
    host.style.left = `${right + width <= window.innerWidth ? right : Math.max(INSET_PX, at.left - width - INSET_PX)}px`;
    host.style.top = `${Math.max(INSET_PX, Math.min(at.top, window.innerHeight - drawer.offsetHeight - INSET_PX))}px`;
    host.style.right = "auto";
  };
  const placer = new ResizeObserver(place);
  placer.observe(drawer);
  const resize = (): void => {
    height = clampPreviewCommentsDrawerHeight(wantedHeight, window.innerHeight);
    host.style.setProperty("--drawer-height", `${height}px`);
    const next = clampPreviewCommentsDrawerWidth(wantedWidth, window.innerWidth);
    if (next !== width) {
      width = next;
      host.style.setProperty("--drawer-width", `${width}px`);
      if (!at) onWidth(width);
    }
    place();
  };
  resize();
  window.addEventListener("resize", resize);
  const outside = (event: Event): void => {
    if (!event.composedPath().includes(host)) {
      close();
      onClose();
    }
  };
  if (at) document.addEventListener("pointerdown", outside, true);
  const shadow = host.attachShadow({ mode: "open" });
  const style = el("style", "");
  style.textContent = STYLES;

  let comments: EvaComment[] = [];
  let shownJson = "";
  let loaded = false;
  let pendingFocus: string | null = null;
  let view: PreviewCommentsView = { kind: "list" };
  let pane: ThreadPane | null = null;
  let scope: DrawerScope = initialScope;
  let status: "open" | "resolved" = "open";
  let detached = new Set<string>();
  const entered = new Set<string>();

  const head = el("div", "head");
  head.appendChild(el("span", "", PREVIEW_COMMENTS_COPY.title));
  const closeButton = el("button", "icon");
  closeButton.type = "button";
  closeButton.setAttribute("aria-label", PREVIEW_COMMENTS_COPY.close);
  closeButton.innerHTML = CLOSE;
  const selectButton = el("button", "icon");
  selectButton.type = "button";
  selectButton.setAttribute("aria-label", PREVIEW_COMMENTS_COPY.selectElement);
  selectButton.title = `${PREVIEW_COMMENTS_COPY.selectElement} (${selectShortcutLabel})`;
  selectButton.innerHTML = CLICK;
  selectButton.addEventListener("click", onSelectElement);
  const actions = el("div", "actions");
  actions.append(selectButton, closeButton);
  head.appendChild(actions);
  const filters = el("div", "filters");
  const list = el("div", "list");
  drawer.append(head, filters, list);
  shadow.append(
    style,
    drawer,
    resizeHandle(true, PREVIEW_COMMENTS_DRAWER.resizeLabel, () => width, (px, persist) => {
      wantedWidth = clampPreviewCommentsDrawerWidth(px, window.innerWidth);
      resize();
      if (persist) writeStored(PREVIEW_COMMENTS_DRAWER.storageKey, wantedWidth);
    }),
    resizeHandle(false, PREVIEW_COMMENTS_DRAWER.heightResizeLabel, () => height, (px, persist) => {
      wantedHeight = clampPreviewCommentsDrawerHeight(px, window.innerHeight);
      resize();
      if (persist) {
        writeStored(
          PREVIEW_COMMENTS_DRAWER.heightStorageKey,
          storedPreviewCommentsDrawerHeight(wantedHeight, window.innerHeight),
        );
      }
    }),
  );

  function segment<T extends string>(
    label: string,
    options: { value: T; text: string }[],
    current: T,
    pick: (value: T) => void,
  ): HTMLElement {
    const group = el("div", "seg");
    group.setAttribute("role", "group");
    group.setAttribute("aria-label", label);
    for (const option of options) {
      const button = el("button", "", option.text);
      button.type = "button";
      button.setAttribute("aria-pressed", String(option.value === current));
      button.addEventListener("click", () => pick(option.value));
      group.appendChild(button);
    }
    return group;
  }

  function card(comment: EvaComment): HTMLElement {
    const item = el("div", comment.resolved ? "item done" : "item");
    if (!entered.has(comment.id)) {
      entered.add(comment.id);
      item.classList.add("enter");
    }
    item.dataset.id = comment.id;
    const meta = el("div", "meta");
    const avatar = el("span", "avatar", previewAuthorInitials(comment.author));
    avatar.setAttribute("aria-hidden", "true");
    meta.append(avatar, el("span", "author", comment.author));
    meta.appendChild(el("span", "time", ago(comment.timestamp)));
    item.append(meta, textWithChips(comment.feedback, "feedback"));
    appendMedia(item, shadow, commentImages(comment));
    if (detached.has(comment.id)) {
      item.appendChild(el("p", "detached", PREVIEW_COMMENTS_COPY.detached));
    }
    if (comment.kind === "queued") {
      item.appendChild(el("p", "queued", PREVIEW_COMMENTS_COPY.queued));
      return item;
    }
    const reply = comment.reply;
    if (reply && (reply.status === "working" || reply.status === "done")) {
      item.appendChild(evaReplyBox(reply));
    }
    if (comment.resolved) {
      item.appendChild(resolvedNote(comment.resolved));
    }
    const row = el("div", "row");
    const threadButton = el("button", "");
    threadButton.type = "button";
    threadButton.innerHTML = REPLY;
    threadButton.append(
      document.createTextNode(
        comment.replies > 0
          ? PREVIEW_COMMENTS_COPY.viewReplies(comment.replies)
          : PREVIEW_COMMENTS_COPY.reply,
      ),
    );
    threadButton.addEventListener("click", () => openThread(comment.id));
    row.appendChild(threadButton);
    const toggle = resolveButton(comment);
    row.appendChild(toggle);
    const open = el("button", "secondary");
    open.type = "button";
    open.append(document.createTextNode(PREVIEW_COMMENTS_COPY.view));
    open.insertAdjacentHTML("beforeend", ARROW_UP_RIGHT);
    open.addEventListener("click", () => {
      if (pathOnly(comment.pagePath) === pathOnly(window.location.pathname)) {
        onReveal(comment);
        if (detached.has(comment.id) && comment.snapshotUrl) {
          openImageLightbox(shadow, [comment.snapshotUrl], 0);
        }
      } else {
        openPage(comment.pagePath, scope, comment.id);
      }
    });
    row.appendChild(open);
    item.appendChild(row);
    return item;
  }

  function resolveButton(comment: EvaComment): HTMLButtonElement {
    const toggle = el("button", "");
    toggle.type = "button";
    toggle.innerHTML = comment.resolved ? UNDO : CHECK;
    toggle.append(
      document.createTextNode(
        comment.resolved ? PREVIEW_COMMENTS_COPY.reopen : PREVIEW_COMMENTS_COPY.resolve,
      ),
    );
    toggle.addEventListener("click", () => {
      toggle.disabled = true;
      void setCommentResolved(session, comment.id, !comment.resolved)
        .then(refresh)
        .catch(() => {});
    });
    return toggle;
  }

  function openThread(id: string): void {
    view = { kind: "thread", id };
    render();
  }

  function showList(): void {
    view = { kind: "list" };
    render();
  }

  function threadIds(): string[] {
    const here = pathOnly(window.location.pathname + window.location.search);
    const shown = comments.filter(
      (c) =>
        c.kind === "message" &&
        (c.resolved !== null) === (status === "resolved") &&
        (scope === "all" || pathOnly(c.pagePath) === here),
    );
    if (scope === "page") return shown.map((c) => c.id);
    const groups = new Map<string, string[]>();
    for (const c of shown) {
      const key = pathOnly(c.pagePath);
      groups.set(key, [...(groups.get(key) ?? []), c.id]);
    }
    return [...groups.values()].flat();
  }

  function renderThread(comment: EvaComment): void {
    if (!pane || pane.id !== comment.id) {
      pane = openThreadPane(session, people, shadow, comment.id, {
        onBack: showList,
        onStep: openThread,
        onClose: () => {
          close();
          onClose();
        },
        onSent: () => void refresh(),
      });
    }
    if (drawer.firstChild !== pane.head) {
      drawer.replaceChildren(pane.head, pane.body, pane.footer);
    }
    const ids = threadIds();
    const here = pathOnly(window.location.pathname);
    pane.update({
      root: threadRoot(comment, pathOnly(comment.pagePath) === here),
      previous: previewThreadStep(ids, comment.id, -1),
      next: previewThreadStep(ids, comment.id, 1),
    });
  }

  function threadRoot(comment: EvaComment, onThisPage: boolean): HTMLElement {
    const root = el("div", "");
    root.append(
      who(el("span", "avatar", previewAuthorInitials(comment.author)), comment.author, comment.timestamp),
    );
    root.appendChild(textWithChips(comment.feedback, "text"));
    appendMedia(root, shadow, commentImages(comment));
    if (detached.has(comment.id)) {
      root.appendChild(el("p", "detached", PREVIEW_COMMENTS_COPY.detached));
    }
    const page = el(onThisPage ? "div" : "button", "page");
    page.innerHTML = WORLD;
    const label = el("span", "");
    if (comment.pageTitle) label.appendChild(el("b", "", comment.pageTitle));
    label.appendChild(el("small", "", comment.pagePath));
    page.appendChild(label);
    if (page instanceof HTMLButtonElement) {
      page.type = "button";
      page.setAttribute("aria-label", PREVIEW_COMMENTS_COPY.pageCard(comment.pagePath));
      page.addEventListener("click", () => openPage(comment.pagePath, scope));
    }
    root.appendChild(page);
    const reply = comment.reply;
    if (reply && (reply.status === "working" || reply.status === "done")) {
      root.appendChild(evaReplyBox(reply));
    }
    if (comment.resolved) root.appendChild(resolvedNote(comment.resolved));
    const actions = el("div", "root-actions");
    actions.appendChild(resolveButton(comment));
    root.appendChild(actions);
    return root;
  }

  function render(): void {
    const active = shadow.activeElement;
    const current = view;
    const threadComment =
      current.kind === "thread" ? comments.find((c) => c.id === current.id) : undefined;
    if (view.kind === "thread" && !threadComment) view = { kind: "list" };
    if (threadComment) {
      renderThread(threadComment);
      onCount(comments.filter((c) => c.resolved === null).length);
      if (active instanceof HTMLElement && active.isConnected) active.focus();
      return;
    }
    if (drawer.firstChild !== head) {
      pane = null;
      drawer.replaceChildren(head, filters, list);
    }
    const here = pathOnly(window.location.pathname + window.location.search);
    const isDone = (c: EvaComment) => c.resolved !== null;
    const inScope = (c: EvaComment) => scope === "all" || pathOnly(c.pagePath) === here;
    const inStatus = (c: EvaComment) => isDone(c) === (status === "resolved");
    const withStatus = comments.filter(inStatus);
    const withScope = comments.filter(inScope);
    const resolvedCount = withScope.filter(isDone).length;
    const onPage = withStatus.filter((c) => pathOnly(c.pagePath) === here).length;

    filters.replaceChildren(
      segment(
        "Which pages",
        [
          { value: "page" as const, text: `On this page (${onPage})` },
          { value: "all" as const, text: `All comments (${withStatus.length})` },
        ],
        scope,
        (value) => {
          scope = value;
          render();
        },
      ),
      segment(
        "Open or resolved",
        [
          { value: "open" as const, text: `Open (${withScope.length - resolvedCount})` },
          { value: "resolved" as const, text: `Resolved (${resolvedCount})` },
        ],
        status,
        (value) => {
          status = value;
          render();
        },
      ),
    );

    const shown = withStatus.filter(inScope);
    if (!loaded) {
      list.replaceChildren(el("p", "empty", "Loading…"));
    } else if (shown.length === 0) {
      list.replaceChildren(
        el(
          "p",
          "empty",
          status === "resolved"
            ? "No resolved comments."
            : scope === "page"
              ? "No open comments on this page. Use Select element to add one."
              : "No open comments. Use Select element to add one.",
        ),
      );
    } else {
      if (scope === "all") {
        const groups = new Map<string, EvaComment[]>();
        for (const comment of shown) {
          const key = pathOnly(comment.pagePath);
          groups.set(key, [...(groups.get(key) ?? []), comment]);
        }
        list.replaceChildren(
          ...[...groups].map(([path, group]) => {
            const section = el("section", "group");
            const heading = el("h3", "");
            if (path === here) {
              heading.textContent = path;
            } else {
              const link = el("button", "", path);
              link.type = "button";
              link.addEventListener("click", () => openPage(path, scope));
              heading.appendChild(link);
            }
            section.append(heading, ...group.map(card));
            return section;
          }),
        );
      } else {
        const section = el("section", "group");
        section.append(...shown.map(card));
        list.replaceChildren(section);
      }
    }
    onCount(comments.filter((c) => !isDone(c)).length);
    if (active instanceof HTMLElement && active.isConnected) active.focus();
  }

  function refresh(): Promise<void> {
    return listComments(session).then(
      (next) => {
        const json = JSON.stringify(next);
        comments = next;
        const changed = !loaded || json !== shownJson;
        shownJson = json;
        loaded = true;
        if (changed) {
          render();
          onComments(next);
        }
        if (pendingFocus !== null) {
          const id = pendingFocus;
          pendingFocus = null;
          focus(id);
        }
        if (pane) pane.refresh();
      },
      () => {
        loaded = true;
        render();
      },
    );
  }

  function focus(id: string): void {
    const comment = comments.find((c) => c.id === id);
    if (!comment) return;
    if (comment.kind === "message") {
      openThread(id);
      return;
    }
    view = { kind: "list" };
    status = comment.resolved ? "resolved" : "open";
    render();
    const item = list.querySelector<HTMLElement>(`[data-id="${CSS.escape(id)}"]`);
    if (!item) return;
    item.scrollIntoView({ block: "nearest", behavior: "smooth" });
    item.classList.remove("focus");
    void item.offsetWidth;
    item.classList.add("focus");
  }

  let closed = false;
  function close(): void {
    if (closed) return;
    closed = true;
    window.clearInterval(timer);
    window.removeEventListener("resize", resize);
    document.removeEventListener("pointerdown", outside, true);
    placer.disconnect();
    host.remove();
  }
  closeButton.addEventListener("click", () => {
    close();
    onClose();
  });
  for (const type of ["keydown", "keyup", "keypress"]) {
    shadow.addEventListener(type, (event) => event.stopPropagation());
  }
  shadow.addEventListener("keydown", (event) => {
    if (event instanceof KeyboardEvent && event.key === "Escape") {
      if (view.kind === "thread" && !at) {
        showList();
        return;
      }
      close();
      onClose();
    }
  });

  document.documentElement.appendChild(host);
  render();
  void refresh();
  window.requestAnimationFrame(() => drawer.classList.add("in"));
  const timer = window.setInterval(() => void refresh(), POLL_MS);

  return {
    setDetached(ids) {
      const next = new Set(ids);
      if (next.size === detached.size && ids.every((id) => detached.has(id))) {
        return;
      }
      detached = next;
      render();
    },
    focusComment(id) {
      if (loaded) focus(id);
      else pendingFocus = id;
    },
    refresh: () => void refresh(),
    close,
  };
}

function who(avatar: HTMLElement, name: string, at: number): HTMLElement {
  const row = el("div", "who");
  row.append(avatar, el("span", "name", name), el("span", "when", ago(at)));
  return row;
}

function textWithChips(text: string, className: string): HTMLElement {
  const node = el("p", className);
  for (const part of previewCommentTextParts(text)) {
    node.append(
      part.kind === "chip" ? el("span", "mention", part.text) : document.createTextNode(part.text),
    );
  }
  return node;
}

function commentImages(comment: EvaComment): EvaAttachment[] {
  return previewCommentImages(comment.snapshotUrl || undefined, comment.attachments);
}

function appendMedia(parent: HTMLElement, shadow: ShadowRoot, items: readonly EvaAttachment[]): void {
  if (items.length === 0) return;
  const images = items.filter((item) => isImageContentType(item.contentType)).map((item) => item.url);
  const row = el("div", "thumbs");
  for (const item of items) {
    if (isImageContentType(item.contentType)) {
      const thumb = el("button", "thumb");
      thumb.type = "button";
      thumb.setAttribute("aria-label", "Attached image");
      const image = el("img", "");
      image.src = item.url;
      image.alt = "Attached image";
      image.loading = "lazy";
      image.addEventListener("error", () => thumb.remove());
      thumb.appendChild(image);
      const index = images.indexOf(item.url);
      thumb.addEventListener("click", () => openImageLightbox(shadow, images, index));
      row.appendChild(thumb);
    } else {
      const link = el("a", "", labelForAttachment(undefined, item.contentType));
      link.href = item.url;
      link.target = "_blank";
      link.rel = "noreferrer";
      row.appendChild(link);
    }
  }
  parent.appendChild(row);
}

function evaReplyBox(reply: { status: string; excerpt: string }): HTMLElement {
  const box = el("div", "reply");
  box.appendChild(el("b", "", "Eva"));
  if (reply.status === "working") {
    const working = el("p", "working");
    working.append(el("i", ""), document.createTextNode(PREVIEW_COMMENTS_COPY.working));
    box.appendChild(working);
  } else {
    box.appendChild(el("p", "", reply.excerpt));
  }
  return box;
}

function resolvedNote(resolved: { at: number; byName: string }): HTMLElement {
  return el("p", "note", `Resolved by ${resolved.byName} · ${ago(resolved.at)}`);
}

function iconButton(svg: string, label: string): HTMLButtonElement {
  const button = el("button", "icon");
  button.type = "button";
  button.innerHTML = svg;
  button.setAttribute("aria-label", label);
  return button;
}

interface ThreadPane {
  id: string;
  head: HTMLElement;
  body: HTMLElement;
  footer: HTMLElement;
  update(next: { root: HTMLElement; previous: string | null; next: string | null }): void;
  refresh(): void;
}

function openThreadPane(
  session: EvaSession,
  people: Promise<PickerItem[]>,
  shadow: ShadowRoot,
  id: string,
  handlers: {
    onBack: () => void;
    onStep: (id: string) => void;
    onClose: () => void;
    onSent: () => void;
  },
): ThreadPane {
  const head = el("div", "thread-head");
  const back = el("button", "back");
  back.type = "button";
  back.innerHTML = BACK;
  back.append(document.createTextNode(PREVIEW_COMMENTS_COPY.back));
  back.addEventListener("click", handlers.onBack);
  const up = iconButton(CHEVRON_UP, PREVIEW_COMMENTS_COPY.previousThread);
  const down = iconButton(CHEVRON_DOWN, PREVIEW_COMMENTS_COPY.nextThread);
  const close = iconButton(CLOSE, PREVIEW_COMMENTS_COPY.close);
  close.addEventListener("click", handlers.onClose);
  let previous: string | null = null;
  let next: string | null = null;
  up.addEventListener("click", () => previous && handlers.onStep(previous));
  down.addEventListener("click", () => next && handlers.onStep(next));
  const actions = el("div", "actions");
  actions.append(up, down, close);
  head.append(back, actions);

  const body = el("div", "thread-body");
  const rootSlot = el("div", "");
  const posts = el("div", "thread-body");
  posts.style.padding = "0";
  posts.style.overflow = "visible";
  body.append(rootSlot, posts);

  const footer = el("div", "footer");
  const compose = el("div", "compose");
  const field = el("textarea", "");
  field.rows = 1;
  field.placeholder = PREVIEW_COMMENTS_COPY.threadReplyPlaceholder;
  field.setAttribute("aria-label", PREVIEW_COMMENTS_COPY.threadReplyPlaceholder);
  const send = iconButton(SEND, PREVIEW_COMMENTS_COPY.sendReply);
  const mentions = mentionList(field, people, () => {});
  const error = el("p", "error");
  error.hidden = true;
  const showError = (message: string): void => {
    error.textContent = message;
    error.hidden = false;
  };
  const tray = attachmentTray({
    field,
    dropZone: compose,
    onChange: () => {},
    onError: showError,
  });
  const line = el("div", "line");
  line.append(tray.plus, field, send);
  compose.append(mentions.list, tray.strip, line);
  footer.append(compose, error);

  let shown = "";
  function refresh(): void {
    void listThread(session, id).then(
      (replies) => {
        const json = JSON.stringify(replies);
        if (json === shown) return;
        shown = json;
        posts.replaceChildren(
          ...replies.map((reply) => {
            const post = el("div", "post");
            const avatar = el("span", "avatar");
            if (reply.eva) avatar.innerHTML = EVA;
            else avatar.textContent = previewAuthorInitials(reply.author);
            post.appendChild(who(avatar, reply.author, reply.timestamp));
            if (reply.working) {
              const working = el("p", "working");
              working.append(el("i", ""), document.createTextNode(PREVIEW_COMMENTS_COPY.working));
              post.appendChild(working);
            } else {
              if (reply.text) post.appendChild(textWithChips(reply.text, "text"));
              appendMedia(post, shadow, reply.attachments);
            }
            return post;
          }),
        );
      },
      () => {},
    );
  }

  function submit(): void {
    const content = mentions.note();
    const files = tray.files();
    if ((!content && files.length === 0) || send.disabled) return;
    send.disabled = true;
    tray.lock(true);
    error.hidden = true;
    const done = (): void => {
      send.disabled = false;
      tray.lock(false);
    };
    Promise.all(files.map((file) => uploadAttachment(session, file)))
      .catch(() => {
        throw new Error("Couldn't upload the attachments. Try again.");
      })
      .then((attachments) => sendReply(session, id, content, attachments))
      .then(
        () => {
          done();
          mentions.load("");
          tray.clear();
          refresh();
          handlers.onSent();
        },
        (reason: unknown) => {
          done();
          showError(reason instanceof Error ? reason.message : "Could not send");
        },
      );
  }
  send.addEventListener("click", submit);
  field.addEventListener("keydown", (event) => {
    if (mentions.keydown(event)) return;
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  });
  refresh();
  return {
    id,
    head,
    body,
    footer,
    update(state) {
      rootSlot.replaceChildren(state.root);
      previous = state.previous;
      next = state.next;
      up.disabled = previous === null;
      down.disabled = next === null;
    },
    refresh,
  };
}
