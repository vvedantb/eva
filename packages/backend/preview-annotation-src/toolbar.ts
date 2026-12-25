import { PREVIEW_OVERLAY_Z } from "@eva/shared/previewOverlay";
import {
  applyTheme,
  getTheme,
  setTheme,
  type ToolbarTheme,
} from "./theme";
import { PREVIEW_COMMENTS_COPY } from "@eva/shared/previewComments";
import type { EvaViewer } from "@eva/shared/previewCommentsApi";
import { userInitials } from "@eva/shared/userInitials";

export interface ToolbarView {
  selecting: boolean;
  frozen: boolean;
  selectEnabled: boolean;
  selectShortcutLabel: string;
  commentsEnabled: boolean;
  commentsActive: boolean;
  commentCount: number;
  sketchEnabled: boolean;
  sketchActive: boolean;
  capturing: boolean;
  drawerInset: number;
  viewers: EvaViewer[];
}

export interface ToolbarActions {
  select(): void;
  comments(): void;
  freeze(): void;
  sketch(): void;
  screenshot(): void;
}

export interface Toolbar {
  update(patch: Partial<ToolbarView>): void;
  setTheme(theme: ToolbarTheme): void;
}

type ToolName = keyof ToolbarActions;

const STORAGE_KEY = "eva-preview-toolbar";
const DRAG_THRESHOLD_PX = 4;
const TIP_DELAY_MS = 300;
const EDGE_PX = 8;
const MAX_AVATARS = 3;
const SVG_NS = "http://www.w3.org/2000/svg";

const TOOL_ICONS: Record<ToolName, string[]> = {
  select: [
    "M3 12l3 0",
    "M12 3l0 3",
    "M7.8 7.8l-2.2 -2.2",
    "M16.2 7.8l2.2 -2.2",
    "M7.8 16.2l-2.2 2.2",
    "M12 12l9 3l-4 2l-2 4l-3 -9",
  ],
  comments: [
    "M21 14l-3 -3h-7a1 1 0 0 1 -1 -1v-6a1 1 0 0 1 1 -1h9a1 1 0 0 1 1 1v10",
    "M14 15v2a1 1 0 0 1 -1 1h-7l-3 3v-10a1 1 0 0 1 1 -1h2",
  ],
  freeze: [
    "M6 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12",
    "M14 6a1 1 0 0 1 1 -1h2a1 1 0 0 1 1 1v12a1 1 0 0 1 -1 1h-2a1 1 0 0 1 -1 -1l0 -12",
  ],
  sketch: [
    "M4 20h4l10.5 -10.5a2.828 2.828 0 1 0 -4 -4l-10.5 10.5v4",
    "M13.5 6.5l4 4",
  ],
  screenshot: [
    "M5 7h1a2 2 0 0 0 2 -2a1 1 0 0 1 1 -1h6a1 1 0 0 1 1 1a2 2 0 0 0 2 2h1a2 2 0 0 1 2 2v9a2 2 0 0 1 -2 2h-14a2 2 0 0 1 -2 -2v-9a2 2 0 0 1 2 -2",
    "M9 13a3 3 0 1 0 6 0a3 3 0 0 0 -6 0",
  ],
};

const TOOL_LABELS: Record<ToolName, string> = {
  select: PREVIEW_COMMENTS_COPY.selectElement,
  comments: "Comments",
  freeze: "Freeze animations",
  sketch: "Sketch",
  screenshot: "Screenshot",
};

const TOOL_ORDER: ToolName[] = [
  "select",
  "comments",
  "freeze",
  "sketch",
  "screenshot",
];

const STYLES = `
:host { all: initial; position: fixed; z-index: ${PREVIEW_OVERLAY_Z.toolbar}; font: 13px/1.3 var(--font); --ease: cubic-bezier(0.2, 0, 0, 1); }
.bar { display: flex; align-items: center; height: 40px; box-sizing: border-box; padding: 4px; border-radius: 999px; background: var(--surface); color: var(--surface-text); box-shadow: var(--bar-shadow); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); touch-action: none; }
button { all: unset; box-sizing: border-box; position: relative; display: flex; align-items: center; justify-content: center; width: 32px; height: 32px; border-radius: 999px; cursor: pointer; color: var(--idle-text); transition: transform 120ms ease; }
button:hover { background: var(--hover-bg); color: var(--hover-text); }
button:active { transform: scale(0.96); }
button:focus-visible { outline: 2px solid var(--primary); outline-offset: 2px; }
button[aria-pressed="true"] { background: var(--active-bg); color: var(--active-text); }
button:disabled { opacity: 0.45; cursor: default; pointer-events: none; }
button[hidden], .badge[hidden], .tip[hidden] { display: none; }
.tools { display: flex; align-items: center; gap: 3px; }
svg.icon { width: 16px; height: 16px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
.badge { position: absolute; top: -2px; right: -2px; display: flex; align-items: center; justify-content: center; min-width: 16px; height: 16px; padding: 0 4px; box-sizing: border-box; border-radius: 999px; background: var(--badge-bg); color: var(--badge-text); font-size: 11px; font-weight: 500; font-variant-numeric: tabular-nums; box-shadow: 0 0 0 2px var(--surface); }
.viewers { display: flex; align-items: center; padding: 0 6px 0 4px; }
.viewers[hidden] { display: none; }
.viewer { display: flex; align-items: center; justify-content: center; width: 24px; height: 24px; margin-left: -6px; border-radius: 999px; background: var(--badge-bg); color: #fff; font-size: 10px; font-weight: 500; box-shadow: 0 0 0 2px var(--surface); cursor: default; user-select: none; }
.viewer:first-child { margin-left: 0; }
.viewer.more { color: var(--badge-text); }
.tip { position: absolute; bottom: calc(100% + 6px); left: 0; padding: 6px 10px; border-radius: var(--tip-radius); background: var(--surface); color: var(--surface-text); box-shadow: var(--tip-shadow); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); font-size: 13px; white-space: nowrap; pointer-events: none; transform: translateX(-50%); }
`;

interface StoredToolbar {
  right: number;
  top: number;
}

function readStored(): StoredToolbar | null {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const right = Reflect.get(parsed, "right");
    const top = Reflect.get(parsed, "top");
    if (typeof right !== "number" || typeof top !== "number") return null;
    return { right, top };
  } catch {
    return null;
  }
}

function writeStored(value: StoredToolbar): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(value));
  } catch {
  }
}

function svgElement(
  tag: "svg" | "path" | "circle" | "polygon",
  attrs: Record<string, string>,
): SVGElement {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [name, value] of Object.entries(attrs)) {
    element.setAttribute(name, value);
  }
  return element;
}

function toolIcon(tool: ToolName): SVGElement {
  const svg = svgElement("svg", { viewBox: "0 0 24 24", class: "icon" });
  for (const d of TOOL_ICONS[tool]) svg.appendChild(svgElement("path", { d }));
  return svg;
}

export function mountToolbar(
  actions: ToolbarActions,
  initial: Partial<ToolbarView>,
): Toolbar {
  const view: ToolbarView = {
    selecting: false,
    frozen: false,
    selectEnabled: true,
    selectShortcutLabel: "",
    commentsEnabled: false,
    commentsActive: false,
    commentCount: 0,
    sketchEnabled: false,
    sketchActive: false,
    capturing: false,
    drawerInset: 0,
    viewers: [],
    ...initial,
  };
  const stored = readStored();

  const host = document.createElement("div");
  host.setAttribute("data-eva-annotate-overlay", "1");
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = STYLES;

  const bar = document.createElement("div");
  bar.className = "bar";
  bar.style.position = "relative";

  const tip = document.createElement("div");
  tip.className = "tip";
  tip.hidden = true;
  let tipTimer = 0;
  function showTip(button: HTMLElement, label: string): void {
    window.clearTimeout(tipTimer);
    tipTimer = window.setTimeout(() => {
      tip.textContent = label;
      tip.style.left = `${button.offsetLeft + button.offsetWidth / 2}px`;
      const above = host.getBoundingClientRect().top > 40;
      tip.style.bottom = above ? "calc(100% + 6px)" : "auto";
      tip.style.top = above ? "auto" : "calc(100% + 6px)";
      tip.hidden = false;
    }, TIP_DELAY_MS);
  }
  function hideTip(): void {
    window.clearTimeout(tipTimer);
    tip.hidden = true;
  }
  function withTip(button: HTMLElement, label: () => string): void {
    button.addEventListener("pointerenter", () => showTip(button, label()));
    button.addEventListener("pointerleave", hideTip);
    button.addEventListener("pointerdown", hideTip);
  }

  const tools = document.createElement("div");
  tools.className = "tools";
  const buttons = new Map<ToolName, HTMLButtonElement>();
  let badge: HTMLSpanElement | null = null;
  for (const tool of TOOL_ORDER) {
    const button = document.createElement("button");
    button.type = "button";
    withTip(button, () =>
      tool === "select" && view.selectShortcutLabel
        ? `${TOOL_LABELS.select} (${view.selectShortcutLabel})`
        : TOOL_LABELS[tool],
    );
    button.setAttribute("aria-label", TOOL_LABELS[tool]);
    button.appendChild(toolIcon(tool));
    if (tool === "comments") {
      badge = document.createElement("span");
      badge.className = "badge";
      button.appendChild(badge);
    }
    button.addEventListener("click", () => actions[tool]());
    buttons.set(tool, button);
    tools.appendChild(button);
  }

  const viewers = document.createElement("div");
  viewers.className = "viewers";
  let shownViewers = "";
  function viewerAvatar(text: string, label: string): HTMLSpanElement {
    const avatar = document.createElement("span");
    avatar.className = "viewer";
    avatar.textContent = text;
    avatar.setAttribute("role", "img");
    avatar.setAttribute("aria-label", label);
    withTip(avatar, () => label);
    return avatar;
  }
  function renderViewers(): void {
    const next = JSON.stringify(view.viewers);
    if (shownViewers === next) return;
    shownViewers = next;
    hideTip();
    viewers.hidden = view.viewers.length === 0;
    const fits = view.viewers.length <= MAX_AVATARS;
    const shown = view.viewers.slice(0, fits ? MAX_AVATARS : MAX_AVATARS - 1);
    const rest = view.viewers.slice(shown.length);
    viewers.replaceChildren(
      ...shown.map(({ name, color }) => {
        const avatar = viewerAvatar(userInitials({ fullName: name }), name);
        avatar.style.background = color;
        return avatar;
      }),
    );
    if (rest.length > 0) {
      const more = viewerAvatar(`+${rest.length}`, rest.map(({ name }) => name).join(", "));
      more.classList.add("more");
      viewers.append(more);
    }
  }

  bar.append(viewers, tools, tip);
  shadow.append(style, bar);

  function render(): void {
    renderViewers();
    const pressed: Record<ToolName, boolean> = {
      select: view.selecting,
      comments: view.commentsActive,
      freeze: view.frozen,
      sketch: view.sketchActive,
      screenshot: false,
    };
    const visible: Record<ToolName, boolean> = {
      select: view.selectEnabled,
      comments: view.commentsEnabled,
      freeze: true,
      sketch: view.sketchEnabled,
      screenshot: true,
    };
    for (const tool of TOOL_ORDER) {
      const button = buttons.get(tool);
      if (!button) continue;
      button.hidden = !visible[tool];
      button.setAttribute("aria-pressed", String(pressed[tool]));
    }
    const screenshotButton = buttons.get("screenshot");
    if (screenshotButton) screenshotButton.disabled = view.capturing;
    if (badge) {
      badge.hidden = view.commentCount === 0;
      badge.textContent =
        view.commentCount > 99 ? "99+" : String(view.commentCount);
    }
  }

  function viewportWidth(): number {
    return document.documentElement.clientWidth;
  }

  function rightOf(rect: DOMRect): number {
    return viewportWidth() - rect.right;
  }

  let position = {
    right: stored?.right ?? 16,
    top: stored?.top ?? window.innerHeight - 40 - 16,
  };

  function clampIntoView(): void {
    const rect = host.getBoundingClientRect();
    const maxRight = Math.max(EDGE_PX, viewportWidth() - rect.width - EDGE_PX);
    const minRight = Math.min(maxRight, view.drawerInset + EDGE_PX);
    const maxTop = Math.max(EDGE_PX, window.innerHeight - rect.height - EDGE_PX);
    host.style.right = `${Math.min(Math.max(minRight, position.right), maxRight)}px`;
    host.style.top = `${Math.min(Math.max(EDGE_PX, position.top), maxTop)}px`;
  }

  function save(): void {
    writeStored(position);
  }

  let dragStart: {
    pointerId: number;
    x: number;
    y: number;
    right: number;
    top: number;
  } | null = null;
  let dragged = false;

  bar.addEventListener("pointerdown", (event) => {
    if (event.button !== 0) return;
    const rect = host.getBoundingClientRect();
    dragStart = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      right: rightOf(rect),
      top: rect.top,
    };
    dragged = false;
  });
  bar.addEventListener("pointermove", (event) => {
    if (!dragStart || event.pointerId !== dragStart.pointerId) return;
    const dx = event.clientX - dragStart.x;
    const dy = event.clientY - dragStart.y;
    if (!dragged) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD_PX) return;
      dragged = true;
      hideTip();
      bar.setPointerCapture(event.pointerId);
    }
    position = { right: dragStart.right - dx, top: dragStart.top + dy };
    clampIntoView();
  });
  function endDrag(event: PointerEvent): void {
    if (!dragStart || event.pointerId !== dragStart.pointerId) return;
    dragStart = null;
    if (!dragged) return;
    const rect = host.getBoundingClientRect();
    position = { right: rightOf(rect), top: rect.top };
    save();
  }
  bar.addEventListener("pointerup", endDrag);
  bar.addEventListener("pointercancel", endDrag);
  bar.addEventListener(
    "click",
    (event) => {
      if (!dragged) return;
      dragged = false;
      event.stopPropagation();
    },
    true,
  );

  window.addEventListener("resize", clampIntoView);

  applyTheme(host, getTheme());

  render();
  document.documentElement.appendChild(host);
  clampIntoView();

  return {
    update(patch) {
      Object.assign(view, patch);
      render();
      clampIntoView();
    },
    setTheme(theme) {
      setTheme(theme);
      applyTheme(host, theme);
    },
  };
}
