import { formatForDisplay, parseHotkey } from "@tanstack/hotkeys";
import type { installPreviewHooks } from "./early";
import {
  PREVIEW_OVERLAY_Z,
  PREVIEW_PIN_CURSOR,
  previewCommentsDrawerReserve,
  type PreviewPinRect,
} from "@eva/shared/previewOverlay";
import {
  PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY,
  type PREVIEW_FRAME_MESSAGE,
  type PreviewHotkey,
  type PreviewToastTone,
} from "@eva/shared/previewFrameMessages";
import {
  nextPreviewSelectMode,
  parsePreviewCommentAnchor,
  PREVIEW_TOAST_COPY,
  previewCommentModeNotice,
  previewCommentRoute,
  previewElementPath,
  previewPagePathname,
  previewThreadMessageCount,
  type PreviewCommentAnchor,
  type PreviewPagePoint,
  type PreviewSelectEvent,
  type PreviewSelectMode,
} from "@eva/shared/previewComments";
import {
  listComments,
  loadEvaSession,
  sendComment,
  setCommentResolved,
  type EvaComment,
  type EvaSession,
} from "@eva/shared/previewCommentsApi";
import type {
  PreviewCommentsUi,
  PreviewCommentsUiCardHandle,
  PreviewCommentsUiTarget,
} from "@eva/shared/previewCommentsUi";
import { loadCommentsUi, openPageWithDrawer, takeReopen } from "./commentsUi";
import { setTheme as setOverlayTheme, type ToolbarTheme } from "./theme";
import { mountToolbar, type Toolbar } from "./toolbar";
import { setSelectGlow } from "./selectGlow";
import { mountPins, type PinInput } from "./pins";
import { mountToast } from "./toast";

type Msg = typeof PREVIEW_FRAME_MESSAGE;

type InboundType = Msg[
  | "annotateMode"
  | "annotateClear"
  | "screenshotCapture"
  | "snapshotCapture"
  | "webMcpList"
  | "webMcpInvoke"
  | "toolbarState"
  | "toolbarDrawerInset"
  | "commentPins"
  | "commentReveal"];

interface EvaAnnotationContext {
  tagName: string;
  id: string;
  classNames: string[];
  selector: string;
  path: string;
  point: PreviewPagePoint;
  textContent: string;
  outerHTML: string;
  attributes: Record<string, string>;
  boundingRect: {
    top: number;
    left: number;
    width: number;
    height: number;
  };
  computedStyles: {
    color: string;
    backgroundColor: string;
    fontSize: string;
    fontWeight: string;
    fontFamily: string;
    display: string;
    position: string;
    margin: string;
    padding: string;
    borderRadius: string;
  };
  reactComponents: string[];
  accessibility: string;
  nearbyText: string;
  nearbyElements: string;
  fullPath: string;
  stylesSummary: string;
  environment: {
    viewportWidth: number;
    viewportHeight: number;
    devicePixelRatio: number;
    userAgent: string;
  };
  pageUrl: string;
  pagePath: string;
  pageTitle: string;
  capturedAt: number;
}

interface EvaPreviewSnapshotElement {
  role: string;
  name: string;
  selector: string;
  bbox: { x: number; y: number; width: number; height: number };
}

interface EvaPreviewSnapshot {
  url: string;
  title: string;
  loading: boolean;
  visibleText: string;
  interactiveElements: EvaPreviewSnapshotElement[];
  accessibilityTree: Array<{ role: string; name: string }>;
  consoleEntries: Array<{ level: string; text: string; at: number }>;
  networkEntries: Array<{ url: string; status: number; at: number }>;
}

interface EvaWebMcpTool {
  name: string;
  title?: string;
  description: string;
  inputSchema: Record<string, unknown>;
  readOnly: boolean;
  source: "modelContext" | "form";
}

interface EvaWebMcpDiscovery {
  origin: string;
  implementation: string;
  tools: EvaWebMcpTool[];
}

/** Imported by name in `scripts/build-annotation-script.mjs`. @public */
export function evaPreviewAnnotationScript(hooks: ReturnType<typeof installPreviewHooks>): void {
  const ATTR = "data-eva-annotate";
  const STYLE_DEFAULTS = [
    "rgba(0, 0, 0, 0)",
    "rgb(0, 0, 0)",
    "none",
    "normal",
    "auto",
    "0px",
    "static",
    "visible",
    "start",
  ];
  const TEXT_TAGS = [
    "p",
    "span",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "a",
    "li",
    "label",
    "strong",
    "em",
    "td",
    "th",
  ];
  const INPUT_TAGS = ["input", "select", "textarea"];
  const MEDIA_TAGS = ["img", "video", "svg", "canvas"];
  const CONTAINER_TAGS = [
    "div",
    "section",
    "main",
    "article",
    "aside",
    "header",
    "footer",
    "nav",
    "ul",
    "ol",
    "form",
  ];
  const FOCUSABLE_SELECTOR = "a, button, input, select, textarea, [tabindex]";
  const root = document.documentElement;
  if (root.getAttribute(ATTR) === "1") {
    return;
  }
  root.setAttribute(ATTR, "1");

  const { compatibilityTools, compatibilityContext, normalizeToolName, pageModelContext, CONSOLE_RING, NETWORK_RING, parentOrigin } = hooks;

  let modeActive = false;
  let selectedEl: Element | null = null;
  let overlay: HTMLDivElement | null = null;
  let labelEl: HTMLDivElement | null = null;
  let rectRaf = 0;
  let toolbar: Toolbar | null = null;
  let selectionCard: PreviewCommentsUiCardHandle | null = null;
  let evaSession: EvaSession | null = null;
  let detachedIds: string[] = [];
  let commentsUi: Promise<PreviewCommentsUi> | null = null;
  function commentsUiReady(): Promise<PreviewCommentsUi> {
    commentsUi ??= loadCommentsUi({
      session: evaSession,
      host: {
        onDrawerClose: () =>
          toolbar?.update({ commentsActive: false, drawerInset: 0 }),
        onDrawerWidth: (width) =>
          toolbar?.update({ drawerInset: previewCommentsDrawerReserve(width) }),
        onSelectElement: () => changeSelect("drawer"),
        onView: viewComment,
        onOpenPage: (pagePath) => openPageWithDrawer(pagePath, null),
        onCommentsChanged: () => {
          if (evaSession) pollComments(evaSession);
        },
      },
    }).then((ui) => {
      ui.setDetached(detachedIds);
      ui.setSelectShortcut(selectBinding);
      return ui;
    });
    commentsUi.catch(() => {
      commentsUi = null;
      notify("Couldn't load Eva's comments", "error");
    });
    return commentsUi;
  }
  const pins = mountPins({
    onOpen: (id, { left, top, right }) => {
      if (embedded) {
        post({ type: "eva-preview-comment-pin-open", id, pin: { left, top, right } });
        return;
      }
      void commentsUiReady().then((ui) => {
        if (ui.isDrawerOpen()) ui.openDrawer(id);
        else ui.openPopover(id, { left, top, right });
      });
    },
    onResolve: (id) => {
      if (embedded) {
        post({ type: "eva-preview-comment-pin-resolve", id });
        return;
      }
      const session = evaSession;
      if (!session) return;
      void setCommentResolved(session, id, true).then(
        () => pollComments(session),
        () => {},
      );
    },
    onDetached: (ids) => {
      if (embedded) {
        post({ type: "eva-preview-comment-pins-detached", ids });
        return;
      }
      detachedIds = ids;
      void commentsUi?.then((ui) => ui.setDetached(ids));
    },
  });

  function post(
    payload:
      | { type: Msg["annotateReady"] }
      | {
          type: Msg["annotateSelected"];
          context: EvaAnnotationContext;
          rect: {
            top: number;
            left: number;
            width: number;
            height: number;
          };
        }
      | {
          type: Msg["annotateRect"];
          rect: {
            top: number;
            left: number;
            width: number;
            height: number;
          } | null;
        }
      | { type: Msg["annotateDismissed"] }
      | { type: Msg["toast"]; message: string; tone: PreviewToastTone }
      | { type: Msg["commentPinOpen"]; id: string; pin: PreviewPinRect }
      | { type: Msg["commentPinResolve"]; id: string }
      | { type: Msg["commentPinsDetached"]; ids: string[] }
      | {
          type: Msg["toolbarAction"];
          action: "comments" | "sketch" | "screenshot";
        }
      | {
          type: Msg["toolbarAction"];
          action: "select";
          event: PreviewSelectEvent;
        }
      | {
          type: Msg["screenshot"];
          requestId: string;
          dataUrl: string;
        }
      | {
          type: Msg["screenshotError"];
          requestId: string;
          message: string;
        }
      | {
          type: Msg["snapshot"];
          requestId: string;
          snapshot: EvaPreviewSnapshot;
        }
      | {
          type: Msg["snapshotError"];
          requestId: string;
          message: string;
        }
      | {
          type: Msg["webMcpTools"];
          requestId: string;
          origin: string;
          implementation: string;
          tools: EvaWebMcpTool[];
        }
      | {
          type: Msg["webMcpResult"];
          requestId: string;
          name: string;
          result: unknown;
        }
      | {
          type: Msg["webMcpError"];
          requestId: string;
          message: string;
        },
  ): void {
    if (!parentOrigin) return;
    window.parent.postMessage(payload, parentOrigin);
  }

  function ensureOverlay(): void {
    if (overlay) return;
    overlay = document.createElement("div");
    overlay.setAttribute("data-eva-annotate-overlay", "1");
    overlay.style.cssText =
      `position:fixed;pointer-events:none;z-index:${PREVIEW_OVERLAY_Z.hover};border:2px solid #3b82f6;background:rgba(59,130,246,0.12);border-radius:2px;display:none;box-sizing:border-box;`;
    labelEl = document.createElement("div");
    labelEl.setAttribute("data-eva-annotate-overlay", "1");
    labelEl.style.cssText =
      `position:fixed;pointer-events:none;z-index:${PREVIEW_OVERLAY_Z.hover};background:#1e293b;color:#f8fafc;font:12px/1.3 ui-sans-serif,system-ui,sans-serif;padding:2px 6px;border-radius:3px;display:none;max-width:280px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;`;
    document.documentElement.appendChild(overlay);
    document.documentElement.appendChild(labelEl);
  }

  function escapeCssIdent(value: string): string {
    if (typeof CSS !== "undefined" && typeof CSS.escape === "function") {
      return CSS.escape(value);
    }
    return value.replace(/[^a-zA-Z0-9_-]/g, "\\$&");
  }

  function generateSelector(element: HTMLElement): string {
    const parts: string[] = [];
    let current: HTMLElement | null = element;
    while (current && current !== document.body) {
      let selector = current.tagName.toLowerCase();
      if (current.id) {
        selector += "#" + escapeCssIdent(current.id);
        parts.unshift(selector);
        break;
      }
      if (current.className && typeof current.className === "string") {
        const classes = current.className.trim().split(/\s+/).slice(0, 2);
        if (classes.length > 0 && classes[0]) {
          selector += "." + classes.map((c) => escapeCssIdent(c)).join(".");
        }
      }
      const parentEl: HTMLElement | null = current.parentElement;
      if (parentEl) {
        const currentElement = current;
        const siblings: Element[] = [];
        for (let i = 0; i < parentEl.children.length; i++) {
          const child = parentEl.children.item(i);
          if (child && child.tagName === currentElement.tagName) {
            siblings.push(child);
          }
        }
        if (siblings.length > 1) {
          const index = siblings.indexOf(currentElement) + 1;
          selector += ":nth-of-type(" + index + ")";
        }
      }
      parts.unshift(selector);
      current = parentEl;
    }
    return parts.join(" > ");
  }

  function collectReactNames(element: Element): string[] {
    const names: string[] = [];
    let fiber: object | null = null;
    const keys = Object.keys(element);
    for (let i = 0; i < keys.length; i++) {
      const key = keys[i];
      if (!key) continue;
      if (
        !key.startsWith("__reactFiber$") &&
        !key.startsWith("__reactInternalInstance$")
      ) {
        continue;
      }
      const value = Reflect.get(element, key);
      if (value && typeof value === "object") {
        fiber = value;
        break;
      }
    }
    let current = fiber;
    while (current && names.length < 3) {
      const typeVal = Reflect.get(current, "type");
      if (typeof typeVal === "function") {
        const displayName = Reflect.get(typeVal, "displayName");
        const name =
          typeof displayName === "string" && displayName
            ? displayName
            : typeVal.name;
        if (name && names.indexOf(name) === -1) {
          names.push(name);
        }
      }
      const next = Reflect.get(current, "return");
      current = next && typeof next === "object" ? next : null;
    }
    return names;
  }

  function stripClassHash(className: string): string {
    return className.replace(/_[a-zA-Z0-9]{5,}$/, "");
  }

  function firstMeaningfulClass(element: Element): string {
    for (let i = 0; i < element.classList.length; i++) {
      const raw = element.classList.item(i);
      if (!raw) continue;
      const stripped = stripClassHash(raw);
      if (stripped.length >= 3) {
        return stripped;
      }
    }
    return "";
  }

  function describeAccessibility(element: Element): string {
    const parts: string[] = [];
    const role = element.getAttribute("role");
    if (role) parts.push('role="' + role + '"');
    const ariaLabel = element.getAttribute("aria-label");
    if (ariaLabel) parts.push('aria-label="' + ariaLabel + '"');
    const describedBy = element.getAttribute("aria-describedby");
    if (describedBy) parts.push('aria-describedby="' + describedBy + '"');
    const tabIndex = element.getAttribute("tabindex");
    if (tabIndex) parts.push("tabindex=" + tabIndex);
    if (element.getAttribute("aria-hidden") === "true") {
      parts.push("aria-hidden");
    }
    if (element.matches(FOCUSABLE_SELECTOR)) {
      parts.push("focusable");
    }
    return parts.join(", ");
  }

  function describeNearbyText(element: Element): string {
    const parent = element.parentElement;
    if (!parent) return "";
    return (parent.textContent || "").replace(/\s+/g, " ").trim().slice(0, 150);
  }

  function describeSibling(element: Element): string {
    const tag = element.tagName.toLowerCase();
    const cls = firstMeaningfulClass(element);
    let label = cls ? tag + "." + cls : tag;
    if (tag === "button" || tag === "a") {
      const text = (element.textContent || "").replace(/\s+/g, " ").trim();
      if (text) {
        label += ' "' + text.slice(0, 15) + '"';
      }
    }
    return label;
  }

  function describeNearbyElements(element: Element): string {
    const parent = element.parentElement;
    if (!parent) return "";
    const labels: string[] = [];
    for (let i = 0; i < parent.children.length && labels.length < 4; i++) {
      const child = parent.children.item(i);
      if (!child || child === element) continue;
      labels.push(describeSibling(child));
    }
    if (labels.length === 0) return "";
    let summary = labels.join(", ");
    if (parent.children.length > labels.length + 1) {
      summary += " (" + parent.children.length + " total)";
    }
    return summary;
  }

  function pathSegment(element: Element): string {
    const tag = element.tagName.toLowerCase();
    if (element.id) {
      return tag + "#" + element.id;
    }
    const cls = firstMeaningfulClass(element);
    return cls ? tag + "." + cls : tag;
  }

  function buildFullPath(element: Element): string {
    const parts: string[] = [];
    let current: Element | null = element;
    let crossedShadow = false;
    while (current && current.tagName.toLowerCase() !== "html") {
      parts.unshift((crossedShadow ? "⟨shadow⟩ " : "") + pathSegment(current));
      crossedShadow = false;
      const parent: Element | null = current.parentElement;
      if (parent) {
        current = parent;
        continue;
      }
      const root = current.getRootNode();
      if (root instanceof ShadowRoot) {
        current = root.host;
        crossedShadow = true;
        continue;
      }
      current = null;
    }
    return parts.join(" > ");
  }

  function stylePropertiesFor(element: Element): string[] {
    const tag = element.tagName.toLowerCase();
    if (
      tag === "button" ||
      (tag === "a" && element.getAttribute("role") === "button")
    ) {
      return [
        "background-color",
        "color",
        "padding",
        "border-radius",
        "font-size",
      ];
    }
    if (TEXT_TAGS.indexOf(tag) !== -1) {
      return [
        "color",
        "font-size",
        "font-weight",
        "font-family",
        "line-height",
      ];
    }
    if (INPUT_TAGS.indexOf(tag) !== -1) {
      return [
        "background-color",
        "color",
        "padding",
        "border-radius",
        "font-size",
      ];
    }
    if (MEDIA_TAGS.indexOf(tag) !== -1) {
      return ["width", "height", "object-fit", "border-radius"];
    }
    if (CONTAINER_TAGS.indexOf(tag) !== -1) {
      return ["display", "padding", "margin", "gap", "background-color"];
    }
    return ["color", "font-size", "margin", "padding", "background-color"];
  }

  function describeStyles(element: Element): string {
    const styles = window.getComputedStyle(element);
    const properties = stylePropertiesFor(element);
    const parts: string[] = [];
    for (let i = 0; i < properties.length; i++) {
      const property = properties[i];
      if (!property) continue;
      const value = styles.getPropertyValue(property).trim();
      if (!value || STYLE_DEFAULTS.indexOf(value) !== -1) continue;
      parts.push(property + ": " + value);
    }
    return parts.join("; ");
  }

  function captureContext(
    element: HTMLElement,
    point: PreviewPagePoint,
  ): EvaAnnotationContext {
    const rect = element.getBoundingClientRect();
    const styles = window.getComputedStyle(element);
    const classNames = Array.from(element.classList);
    const attributes: Record<string, string> = {};
    const attrs = element.attributes;
    for (
      let i = 0;
      i < attrs.length && Object.keys(attributes).length < 20;
      i++
    ) {
      const attr = attrs.item(i);
      if (!attr) continue;
      attributes[attr.name] = attr.value.slice(0, 200);
    }
    const text = (element.textContent || "").replace(/\s+/g, " ").trim();
    return {
      tagName: element.tagName.toLowerCase(),
      id: element.id || "",
      classNames,
      selector: generateSelector(element),
      path: previewElementPath(element),
      point,
      textContent: text.slice(0, 300),
      outerHTML: element.outerHTML.slice(0, 2048),
      attributes,
      boundingRect: {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      },
      computedStyles: {
        color: styles.color,
        backgroundColor: styles.backgroundColor,
        fontSize: styles.fontSize,
        fontWeight: styles.fontWeight,
        fontFamily: styles.fontFamily,
        display: styles.display,
        position: styles.position,
        margin: styles.margin,
        padding: styles.padding,
        borderRadius: styles.borderRadius,
      },
      reactComponents: collectReactNames(element),
      accessibility: describeAccessibility(element),
      nearbyText: describeNearbyText(element),
      nearbyElements: describeNearbyElements(element),
      fullPath: buildFullPath(element),
      stylesSummary: describeStyles(element),
      environment: {
        viewportWidth: window.innerWidth,
        viewportHeight: window.innerHeight,
        devicePixelRatio: window.devicePixelRatio,
        userAgent: navigator.userAgent,
      },
      pageUrl: window.location.href,
      pagePath: window.location.pathname + window.location.search,
      pageTitle: document.title,
      capturedAt: Date.now(),
    };
  }

  function paintBox(
    target: Element | null,
    label: string,
    selected: boolean,
  ): void {
    ensureOverlay();
    if (!overlay || !labelEl) return;
    if (!target) {
      overlay.style.display = "none";
      labelEl.style.display = "none";
      return;
    }
    const rect = target.getBoundingClientRect();
    overlay.style.display = "block";
    overlay.style.top = rect.top + "px";
    overlay.style.left = rect.left + "px";
    overlay.style.width = Math.max(0, rect.width) + "px";
    overlay.style.height = Math.max(0, rect.height) + "px";
    overlay.style.borderColor = selected ? "#2563eb" : "#3b82f6";
    overlay.style.background = selected
      ? "rgba(37,99,235,0.16)"
      : "rgba(59,130,246,0.12)";
    labelEl.style.display = "block";
    labelEl.textContent = label;
    const labelTop = Math.max(0, rect.top - 22);
    labelEl.style.top = labelTop + "px";
    labelEl.style.left = Math.max(0, rect.left) + "px";
  }

  function elementChip(el: Element): string {
    const tag = el.tagName.toLowerCase();
    const rawClass = el.classList.item(0);
    const stripped = rawClass ? stripClassHash(rawClass) : "";
    const cls =
      el instanceof HTMLElement && rawClass ? "." + (stripped || rawClass) : "";
    return "<" + tag + cls + ">";
  }

  function chipLabel(el: Element): string {
    const react = collectReactNames(el);
    const reactPrefix = react[0] ? react[0] + " " : "";
    return reactPrefix + elementChip(el);
  }

  function clearAll(): void {
    selectionCard?.close();
    selectionCard = null;
    selectedEl = null;
    paintBox(null, "", false);
  }

  let pinCursor: HTMLStyleElement | null = null;
  function setPinCursor(active: boolean): void {
    if (!active) {
      pinCursor?.remove();
      pinCursor = null;
      return;
    }
    if (pinCursor) return;
    pinCursor = document.createElement("style");
    pinCursor.setAttribute("data-eva-annotate-overlay", "1");
    pinCursor.textContent = `html, html *:not([data-eva-annotate-overlay]) { cursor: ${PREVIEW_PIN_CURSOR} !important; }`;
    document.documentElement.appendChild(pinCursor);
  }

  function setMode(active: boolean): void {
    modeActive = active;
    if (active) void loadHtml2Canvas().catch(() => {});
    toolbar?.update({ selecting: active });
    if (window === window.top) setSelectGlow(active);
    setPinCursor(active);
    if (!active) {
      clearAll();
    }
  }

  function scheduleRectReport(): void {
    if (rectRaf) return;
    rectRaf = window.requestAnimationFrame(() => {
      rectRaf = 0;
      if (!selectedEl || !document.contains(selectedEl)) {
        post({ type: "eva-preview-annotate-rect", rect: null });
        selectionCard?.close();
        return;
      }
      const rect = selectedEl.getBoundingClientRect();
      selectionCard?.reposition({
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      });
      post({
        type: "eva-preview-annotate-rect",
        rect: {
          top: rect.top,
          left: rect.left,
          width: rect.width,
          height: rect.height,
        },
      });
      paintBox(selectedEl, chipLabel(selectedEl), true);
    });
  }

  function onMouseMove(event: MouseEvent): void {
    if (!modeActive) return;
    const target = event.target;
    if (!(target instanceof Element)) return;
    if (
      target === overlay ||
      target === labelEl ||
      (target instanceof HTMLElement &&
        target.getAttribute("data-eva-annotate-overlay") === "1")
    ) {
      return;
    }
    if (selectedEl) return;
    paintBox(target, chipLabel(target), false);
  }

  function finishSelection(message: string): void {
    clearAll();
    changeSelect("commentSent");
    notify(message, "success");
  }

  function openCard(
    target: HTMLElement,
    context: EvaAnnotationContext,
    rect: DOMRect,
  ): void {
    selectionCard?.close();
    selectionCard = null;
    const session = evaSession;
    void commentsUiReady().then((ui) => {
      if (selectedEl !== target) return;
      const handle = ui.openCard({
        rect: { top: rect.top, left: rect.left, width: rect.width, height: rect.height },
        mode: session ? "send" : "copy",
        onCancel: clearAll,
        onSubmit: async (note, attachments) => {
          if (!session) {
            const ok = await copyToClipboard(formatContextForClipboard(context, note));
            if (!ok) return "Couldn't copy";
            selectionCard = null;
            finishSelection(PREVIEW_TOAST_COPY.copiedForEva);
            return null;
          }
          const snapshot = captureSelectionSnapshot(target).catch(() => undefined);
          selectionCard = null;
          finishSelection(
            previewCommentRoute(note) === "wake"
              ? PREVIEW_TOAST_COPY.sentToEva
              : PREVIEW_TOAST_COPY.posted,
          );
          try {
            await sendComment(session, {
              feedback: note,
              context,
              snapshot: await snapshot,
              attachments,
            });
            pollComments(session);
            return null;
          } catch (error) {
            const message = error instanceof Error ? error.message : "Couldn't send";
            if (selectionCard || !target.isConnected) {
              notify(message, "error");
              return null;
            }
            selectedEl = target;
            paintBox(target, chipLabel(target), true);
            selectionCard = handle;
            return message;
          }
        },
      });
      selectionCard = handle;
    });
  }

  function onClick(event: MouseEvent): void {
    if (!modeActive) return;
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    if (
      target === overlay ||
      target === labelEl ||
      target.getAttribute("data-eva-annotate-overlay") === "1"
    ) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    selectedEl = target;
    const context = captureContext(target, {
      x: Math.round(event.pageX),
      y: Math.round(event.pageY),
    });
    const rect = target.getBoundingClientRect();
    paintBox(target, chipLabel(target), true);
    if (!embedded) {
      openCard(target, context, rect);
      return;
    }
    post({
      type: "eva-preview-annotate-selected",
      context,
      rect: {
        top: rect.top,
        left: rect.left,
        width: rect.width,
        height: rect.height,
      },
    });
  }

  function matchesHotkey(event: KeyboardEvent, hotkey: PreviewHotkey): boolean {
    if (
      event.ctrlKey !== hotkey.ctrl ||
      event.shiftKey !== hotkey.shift ||
      event.altKey !== hotkey.alt ||
      event.metaKey !== hotkey.meta
    ) {
      return false;
    }
    const key = hotkey.key.toLowerCase();
    const code = event.code.toLowerCase();
    return (
      event.key.toLowerCase() === key ||
      code === "key" + key ||
      code === "digit" + key
    );
  }

  function onKeyDown(event: KeyboardEvent): void {
    const origin = event.composedPath()[0];
    const typing =
      origin instanceof HTMLElement &&
      (origin.isContentEditable ||
        origin.tagName === "INPUT" ||
        origin.tagName === "TEXTAREA" ||
        origin.tagName === "SELECT");
    if (
      selectShortcut &&
      !typing &&
      !event.repeat &&
      !event.isComposing &&
      matchesHotkey(event, selectShortcut)
    ) {
      event.preventDefault();
      changeSelect("shortcut");
      return;
    }
    if (!modeActive) return;
    if (event.key === "Escape") {
      event.preventDefault();
      if (selectedEl) {
        clearAll();
        post({ type: "eva-preview-annotate-dismissed" });
        return;
      }
      changeSelect("exit");
      return;
    }
    if (
      (event.key === "f" || event.key === "F") &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey &&
      !typing
    ) {
      event.preventDefault();
      setFrozen(!frozen);
    }
  }

  let frozen = false;
  let frozenAnimations: Animation[] = [];
  let frozenMedia: HTMLMediaElement[] = [];
  let freezeStyle: HTMLStyleElement | null = null;

  function setFrozen(next: boolean): void {
    if (next === frozen) return;
    frozen = next;
    if (next) {
      frozenAnimations = document
        .getAnimations()
        .filter((animation) => animation.playState === "running");
      for (const animation of frozenAnimations) animation.pause();
      frozenMedia = Array.from(
        document.querySelectorAll<HTMLMediaElement>("video, audio"),
      ).filter((media) => !media.paused);
      for (const media of frozenMedia) media.pause();
      freezeStyle = document.createElement("style");
      freezeStyle.setAttribute("data-eva-annotate", "freeze");
      freezeStyle.textContent =
        "*, *::before, *::after { animation-play-state: paused !important; }";
      document.head.appendChild(freezeStyle);
    } else {
      freezeStyle?.remove();
      freezeStyle = null;
      for (const animation of frozenAnimations) {
        try {
          animation.play();
        } catch {
        }
      }
      for (const media of frozenMedia) void media.play().catch(() => {});
      frozenAnimations = [];
      frozenMedia = [];
    }
    toolbar?.update({ frozen });
  }

  function onScrollOrResize(): void {
    if (!modeActive || !selectedEl) return;
    scheduleRectReport();
  }

  function implicitRole(element: HTMLElement): string {
    const explicit = element.getAttribute("role");
    if (explicit) return explicit;
    const tag = element.tagName.toLowerCase();
    if (tag === "a") return "link";
    if (tag === "button") return "button";
    if (tag === "main") return "main";
    if (tag === "nav") return "navigation";
    if (tag === "header") return "banner";
    if (tag === "footer") return "contentinfo";
    if (tag === "aside") return "complementary";
    if (
      tag === "h1" ||
      tag === "h2" ||
      tag === "h3" ||
      tag === "h4" ||
      tag === "h5" ||
      tag === "h6"
    ) {
      return "heading";
    }
    if (tag === "select") return "combobox";
    if (tag === "textarea") return "textbox";
    if (tag === "input") {
      const type = (element.getAttribute("type") || "text").toLowerCase();
      if (type === "checkbox" || type === "radio") return type;
      if (type === "submit" || type === "button" || type === "reset") {
        return "button";
      }
      return "textbox";
    }
    if (element.isContentEditable) return "textbox";
    return tag;
  }

  function accessibleName(element: HTMLElement): string {
    const labelled = element.getAttribute("aria-label");
    if (labelled) return labelled.replace(/\s+/g, " ").trim().slice(0, 80);
    if (
      element instanceof HTMLInputElement ||
      element instanceof HTMLTextAreaElement
    ) {
      const fromLabel = element.labels?.item(0)?.textContent;
      if (fromLabel) return fromLabel.replace(/\s+/g, " ").trim().slice(0, 80);
      const placeholder = element.getAttribute("placeholder");
      if (placeholder) return placeholder.slice(0, 80);
      const named = element.getAttribute("name") || element.getAttribute("id");
      if (named) return named.slice(0, 80);
      if (element instanceof HTMLTextAreaElement) return "(textarea)";
      const type = (element.getAttribute("type") || "text")
        .toLowerCase()
        .slice(0, 32);
      return "(" + type + " input)";
    }
    if (element instanceof HTMLImageElement) {
      return (element.alt || "").slice(0, 80);
    }
    return (element.textContent || "").replace(/\s+/g, " ").trim().slice(0, 80);
  }

  function isVisibleBox(element: HTMLElement): boolean {
    const rect = element.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return false;
    const styles = window.getComputedStyle(element);
    if (styles.visibility === "hidden" || styles.display === "none") {
      return false;
    }
    if (styles.opacity === "0") return false;
    return true;
  }

  function collectInteractive(): EvaPreviewSnapshotElement[] {
    const selector =
      "a[href], button, input, select, textarea, [role='button'], [role='link'], [role='tab'], [contenteditable='true']";
    const nodes = document.querySelectorAll(selector);
    const out: EvaPreviewSnapshotElement[] = [];
    for (let i = 0; i < nodes.length && out.length < 80; i++) {
      const node = nodes.item(i);
      if (!(node instanceof HTMLElement)) continue;
      if (node.getAttribute("aria-hidden") === "true") continue;
      if (!isVisibleBox(node)) continue;
      const rect = node.getBoundingClientRect();
      out.push({
        role: implicitRole(node),
        name: accessibleName(node),
        selector: generateSelector(node),
        bbox: {
          x: Math.round(rect.left),
          y: Math.round(rect.top),
          width: Math.round(rect.width),
          height: Math.round(rect.height),
        },
      });
    }
    return out;
  }

  function collectA11yTree(): Array<{ role: string; name: string }> {
    const selector =
      "main, nav, header, footer, aside, h1, h2, h3, h4, h5, h6, [role='main'], [role='navigation'], [role='banner'], [role='contentinfo'], [role='complementary']";
    const nodes = document.querySelectorAll(selector);
    const out: Array<{ role: string; name: string }> = [];
    for (let i = 0; i < nodes.length && out.length < 40; i++) {
      const node = nodes.item(i);
      if (!(node instanceof HTMLElement)) continue;
      out.push({
        role: implicitRole(node),
        name: accessibleName(node),
      });
    }
    return out;
  }

  function collectSnapshot(): EvaPreviewSnapshot {
    const bodyText = (document.body?.innerText || "")
      .replace(/\s+/g, " ")
      .trim();
    return {
      url: window.location.href,
      title: document.title || "",
      loading: document.readyState !== "complete",
      visibleText: bodyText.slice(0, 4000),
      interactiveElements: collectInteractive(),
      accessibilityTree: collectA11yTree(),
      consoleEntries: CONSOLE_RING.slice(),
      networkEntries: NETWORK_RING.slice(),
    };
  }

  function modelContextRoot(): object | null {
    return pageModelContext() ?? compatibilityContext;
  }

  function recordFromObject(value: object): Record<string, unknown> {
    const record: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      record[key] = Reflect.get(value, key);
    }
    return record;
  }

  function cloneSchema(value: unknown): Record<string, unknown> {
    let candidate: unknown = value;
    if (typeof candidate === "string") {
      try {
        candidate = JSON.parse(candidate);
      } catch {
        return { type: "object", properties: {} };
      }
    }
    if (candidate === undefined) return { type: "object", properties: {} };
    if (
      candidate === null ||
      typeof candidate !== "object" ||
      Array.isArray(candidate)
    ) {
      return { type: "object", properties: {} };
    }
    try {
      const serialized = JSON.stringify(candidate);
      if (serialized.length > 16_384) return { type: "object", properties: {} };
      const cloned: unknown = JSON.parse(serialized);
      if (
        cloned === null ||
        typeof cloned !== "object" ||
        Array.isArray(cloned)
      ) {
        return { type: "object", properties: {} };
      }
      return recordFromObject(cloned);
    } catch {
      return { type: "object", properties: {} };
    }
  }

  function toolFromUnknown(
    value: unknown,
    source: EvaWebMcpTool["source"],
  ): EvaWebMcpTool | null {
    if (value === null || typeof value !== "object") return null;
    const name = normalizeToolName(Reflect.get(value, "name"));
    const descriptionRaw = Reflect.get(value, "description");
    const description =
      typeof descriptionRaw === "string"
        ? descriptionRaw.trim().slice(0, 4096)
        : "";
    if (!name || !description) return null;
    const titleRaw = Reflect.get(value, "title");
    const title =
      typeof titleRaw === "string" ? titleRaw.trim().slice(0, 256) : "";
    const annotationsRaw = Reflect.get(value, "annotations");
    const readOnly =
      annotationsRaw !== null &&
      typeof annotationsRaw === "object" &&
      Reflect.get(annotationsRaw, "readOnlyHint") === true;
    return {
      name,
      ...(title ? { title } : {}),
      description,
      inputSchema: cloneSchema(Reflect.get(value, "inputSchema")),
      readOnly,
      source,
    };
  }

  function declaredFormFields(form: HTMLFormElement): {
    properties: Record<string, unknown>;
    required: string[];
  } {
    const properties: Record<string, unknown> = {};
    const required: string[] = [];
    for (const element of Array.from(form.elements)) {
      if (
        !(
          element instanceof HTMLInputElement ||
          element instanceof HTMLSelectElement ||
          element instanceof HTMLTextAreaElement
        )
      ) {
        continue;
      }
      if (element.disabled || element.name.trim().length === 0) continue;
      if (properties[element.name]) continue;
      properties[element.name] = { type: "string" };
      if (element.required) required.push(element.name);
    }
    return { properties, required };
  }

  function formToolDescription(form: HTMLFormElement): string {
    return (
      form.getAttribute("tooldescription") ??
      form.getAttribute("data-webmcp-description") ??
      form.getAttribute("aria-label") ??
      ""
    )
      .trim()
      .slice(0, 4096);
  }

  function declarativeTools(): EvaWebMcpTool[] {
    const forms = document.querySelectorAll(
      "form[toolname], form[data-webmcp-tool]",
    );
    const out: EvaWebMcpTool[] = [];
    for (let i = 0; i < forms.length && out.length < 64; i++) {
      const node = forms.item(i);
      if (!(node instanceof HTMLFormElement)) continue;
      const name = normalizeToolName(
        node.getAttribute("toolname") ?? node.getAttribute("data-webmcp-tool"),
      );
      const description = formToolDescription(node);
      if (!name || !description) continue;
      const { properties, required } = declaredFormFields(node);
      out.push({
        name,
        description,
        inputSchema: {
          type: "object",
          properties,
          ...(required.length > 0 ? { required } : {}),
        },
        readOnly: false,
        source: "form",
      });
    }
    return out;
  }

  async function listFromModelContext(): Promise<EvaWebMcpTool[]> {
    const ctx = modelContextRoot();
    if (!ctx) return [];
    const getter =
      Reflect.get(ctx, "getTools") ?? Reflect.get(ctx, "listTools");
    let raw: unknown = Reflect.get(ctx, "tools");
    if (typeof getter === "function") {
      raw = await withPageTimeout(
        `Listing page WebMCP tools timed out after ${PAGE_TOOL_TIMEOUT_MS / 1000} s`,
        () => getter.call(ctx),
      );
    }
    const list = Array.isArray(raw)
      ? raw
      : raw instanceof Map
        ? [...raw.values()]
        : [];
    const out: EvaWebMcpTool[] = [];
    for (const entry of list) {
      const tool = toolFromUnknown(entry, "modelContext");
      if (tool) out.push(tool);
    }
    return out;
  }

  async function collectWebMcp(): Promise<EvaWebMcpDiscovery> {
    const fromApi = await listFromModelContext();
    const fromForms = declarativeTools();
    const byName = new Map<string, EvaWebMcpTool>();
    for (const tool of [...fromApi, ...fromForms]) {
      if (!byName.has(tool.name)) byName.set(tool.name, tool);
    }
    const implementation = pageModelContext()
      ? "native"
      : fromApi.length > 0
        ? "compatibility"
        : fromForms.length > 0
          ? "form"
          : "none";
    return {
      origin: window.location.origin,
      implementation,
      tools: [...byName.values()].slice(0, 64),
    };
  }

  function findDeclarativeForm(name: string): HTMLFormElement | null {
    const forms = document.querySelectorAll(
      "form[toolname], form[data-webmcp-tool]",
    );
    for (let i = 0; i < forms.length; i++) {
      const node = forms.item(i);
      if (!(node instanceof HTMLFormElement)) continue;
      const formName = normalizeToolName(
        node.getAttribute("toolname") ?? node.getAttribute("data-webmcp-tool"),
      );
      if (formName === name && formToolDescription(node)) return node;
    }
    return null;
  }

  function fillDeclarativeForm(
    form: HTMLFormElement,
    args: Record<string, unknown>,
  ): void {
    const declared = new Set(Object.keys(declaredFormFields(form).properties));
    for (const key of Object.keys(args)) {
      if (!declared.has(key)) continue;
      const control = form.elements.namedItem(key);
      const value = args[key];
      const text =
        typeof value === "string" ? value : JSON.stringify(value ?? "");
      if (
        control instanceof HTMLInputElement ||
        control instanceof HTMLTextAreaElement ||
        control instanceof HTMLSelectElement ||
        control instanceof RadioNodeList
      ) {
        control.value = text;
      }
    }
  }

  const PAGE_TOOL_TIMEOUT_MS = 25_000;

  function withPageTimeout(
    timeoutMessage: string,
    run: (signal: AbortSignal) => unknown,
  ): Promise<unknown> {
    const controller = new AbortController();
    return new Promise((resolve, reject) => {
      const timer = window.setTimeout(() => {
        const error = new Error(timeoutMessage);
        controller.abort(error);
        reject(error);
      }, PAGE_TOOL_TIMEOUT_MS);
      Promise.resolve(controller.signal)
        .then(run)
        .then(
          (value) => {
            window.clearTimeout(timer);
            resolve(value);
          },
          (error: unknown) => {
            window.clearTimeout(timer);
            reject(error);
          },
        );
    });
  }

  function asInvokeArgs(value: unknown): Record<string, unknown> | null {
    let candidate: unknown = value;
    if (candidate === undefined) return {};
    if (typeof candidate === "string") {
      try {
        candidate = JSON.parse(candidate);
      } catch {
        return null;
      }
    }
    if (
      candidate === null ||
      typeof candidate !== "object" ||
      Array.isArray(candidate)
    ) {
      return null;
    }
    return recordFromObject(candidate);
  }

  function serializeToolResult(value: unknown): unknown {
    try {
      const serialized = JSON.stringify(value === undefined ? null : value);
      if (serialized === undefined) {
        return { error: "Tool result is not JSON serializable" };
      }
      if (serialized.length > 65_536) {
        return { truncated: true, preview: serialized.slice(0, 2_000) };
      }
      return JSON.parse(serialized);
    } catch {
      return { error: "Tool result is not JSON serializable" };
    }
  }

  function invokeWebMcp(
    name: string,
    args: Record<string, unknown>,
  ): Promise<unknown> {
    const form = findDeclarativeForm(name);
    const waitsForUser = form !== null && !form.hasAttribute("toolautosubmit");
    const timeoutMessage = waitsForUser
      ? `WebMCP form tool "${name}" was filled but not submitted within ${PAGE_TOOL_TIMEOUT_MS / 1000} s: the form has no toolautosubmit attribute, so the browser waits for the user to press submit.`
      : `WebMCP tool "${name}" timed out after ${PAGE_TOOL_TIMEOUT_MS / 1000} s`;
    return withPageTimeout(timeoutMessage, (signal) =>
      invokeWebMcpWithSignal(name, args, signal),
    );
  }

  function parseJsonText(value: unknown): unknown {
    if (typeof value !== "string") return value;
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  async function invokeWebMcpWithSignal(
    name: string,
    args: Record<string, unknown>,
    signal: AbortSignal,
  ): Promise<unknown> {
    const ctx = modelContextRoot();
    if (ctx) {
      const callTool = Reflect.get(ctx, "callTool");
      if (typeof callTool === "function") {
        return await callTool.call(ctx, name, args, { signal });
      }
      const executeTool = Reflect.get(ctx, "executeTool");
      const getter =
        Reflect.get(ctx, "getTools") ?? Reflect.get(ctx, "listTools");
      let listed: unknown = Reflect.get(ctx, "tools");
      if (typeof getter === "function") {
        listed = await getter.call(ctx);
      }
      const list = Array.isArray(listed)
        ? listed
        : listed instanceof Map
          ? [...listed.values()]
          : [];
      const match = list.find((entry) => {
        return (
          entry !== null &&
          typeof entry === "object" &&
          Reflect.get(entry, "name") === name
        );
      });
      if (typeof executeTool === "function" && match) {
        const native = typeof Reflect.get(match, "inputSchema") === "string";
        const result: unknown = await executeTool.call(
          ctx,
          match,
          native ? JSON.stringify(args) : args,
          { signal },
        );
        return native ? parseJsonText(result) : result;
      }
      if (match) {
        const execute = Reflect.get(match, "execute");
        if (typeof execute === "function") {
          return await execute.call(match, args, { signal });
        }
      }
    }
    const registered = compatibilityTools.get(name);
    if (registered) {
      return await registered.execute(args, { signal });
    }
    const form = findDeclarativeForm(name);
    if (form) {
      fillDeclarativeForm(form, args);
      if (typeof form.requestSubmit === "function") form.requestSubmit();
      else form.submit();
      return { submitted: true, name };
    }
    throw new Error(`Unknown WebMCP tool: ${name}`);
  }

  let html2canvasLoad: Promise<void> | null = null;

  function loadHtml2Canvas(): Promise<void> {
    if (typeof Reflect.get(window, "html2canvas") === "function") {
      return Promise.resolve();
    }
    html2canvasLoad ??= new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = "/__eva_preview_proxy/html2canvas.js";
      script.onload = () => {
        if (typeof Reflect.get(window, "html2canvas") === "function") {
          resolve();
          return;
        }
        reject(new Error("Couldn't render this page as an image"));
      };
      script.onerror = () => {
        reject(new Error("Couldn't render this page as an image"));
      };
      document.documentElement.appendChild(script);
    }).catch((error) => {
      html2canvasLoad = null;
      throw error;
    });
    return html2canvasLoad;
  }

  function renderViewportCanvas(): Promise<HTMLCanvasElement> {
    const html2canvas = Reflect.get(window, "html2canvas");
    if (typeof html2canvas !== "function") {
      return Promise.reject(new Error("Couldn't render this page as an image"));
    }
    const result = html2canvas.call(window, document.documentElement, {
      width: window.innerWidth,
      height: window.innerHeight,
      windowWidth: window.innerWidth,
      windowHeight: window.innerHeight,
      x: window.scrollX,
      y: window.scrollY,
      scrollX: -window.scrollX,
      scrollY: -window.scrollY,
      useCORS: true,
      logging: false,
      backgroundColor: null,
      ignoreElements: (element: Element) =>
        element.getAttribute("data-eva-annotate-overlay") === "1",
    });
    if (!(result instanceof Promise)) {
      return Promise.reject(new Error("Couldn't render this page as an image"));
    }
    return result.then((canvas) => {
      if (!(canvas instanceof HTMLCanvasElement)) {
        throw new Error("Couldn't render this page as an image");
      }
      return canvas;
    });
  }

  function captureViewportCanvas(): Promise<HTMLCanvasElement> {
    return loadHtml2Canvas().then(renderViewportCanvas);
  }

  function captureViewport(): Promise<string> {
    return captureViewportCanvas().then((canvas) =>
      canvas.toDataURL("image/png"),
    );
  }

  const SNAPSHOT_MAX_WIDTH = 640;
  const SNAPSHOT_MAX_HEIGHT = 480;
  const SNAPSHOT_PADDING = 80;
  const SNAPSHOT_ASPECT = 4 / 3;

  function snapshotFocus(element: Element, rect: DOMRect): DOMRect {
    const range = document.createRange();
    range.selectNodeContents(element);
    const content = range.getBoundingClientRect();
    if (content.width === 0 || content.height === 0) return rect;
    const left = Math.max(rect.left, content.left);
    const top = Math.max(rect.top, content.top);
    const right = Math.min(rect.right, content.right);
    const bottom = Math.min(rect.bottom, content.bottom);
    return right > left && bottom > top ? new DOMRect(left, top, right - left, bottom - top) : rect;
  }

  function snapshotCrop(focus: DOMRect): { left: number; top: number; width: number; height: number } {
    let width = focus.width + SNAPSHOT_PADDING * 2;
    let height = focus.height + SNAPSHOT_PADDING * 2;
    if (width > height * SNAPSHOT_ASPECT) height = width / SNAPSHOT_ASPECT;
    else if (height > width * SNAPSHOT_ASPECT) width = height / SNAPSHOT_ASPECT;
    width = Math.max(1, Math.min(width, window.innerWidth));
    height = Math.max(1, Math.min(height, window.innerHeight));
    const centreX = focus.left + focus.width / 2;
    const centreY = focus.top + focus.height / 2;
    return {
      left: Math.min(Math.max(0, centreX - width / 2), window.innerWidth - width),
      top: Math.min(Math.max(0, centreY - height / 2), window.innerHeight - height),
      width,
      height,
    };
  }

  function captureSelectionSnapshot(element: Element): Promise<string> {
    const rect = element.getBoundingClientRect();
    const { left, top, width, height } = snapshotCrop(snapshotFocus(element, rect));
    return captureViewportCanvas().then((canvas) => {
      const scale = canvas.width / window.innerWidth;
      const ratio = Math.min(
        1,
        SNAPSHOT_MAX_WIDTH / width,
        SNAPSHOT_MAX_HEIGHT / height,
      );
      const out = document.createElement("canvas");
      out.width = Math.round(width * ratio);
      out.height = Math.round(height * ratio);
      const g = out.getContext("2d");
      if (!g) throw new Error("Couldn't render this page as an image");
      g.fillStyle = "#ffffff";
      g.fillRect(0, 0, out.width, out.height);
      g.drawImage(
        canvas,
        left * scale,
        top * scale,
        width * scale,
        height * scale,
        0,
        0,
        out.width,
        out.height,
      );
      g.strokeStyle = "#3b82f6";
      g.lineWidth = 2;
      g.strokeRect(
        (rect.left - left) * ratio,
        (rect.top - top) * ratio,
        rect.width * ratio,
        rect.height * ratio,
      );
      return out.toDataURL("image/jpeg", 0.8);
    });
  }

  function anchorOf(value: object): PreviewCommentAnchor | null {
    const raw: unknown = Reflect.get(value, "anchor");
    return typeof raw === "object" && raw ? parsePreviewCommentAnchor(raw) : null;
  }

  function parsePin(value: unknown): PinInput[] {
    if (typeof value !== "object" || value === null) return [];
    const read = (key: string): string | undefined => {
      const field = Reflect.get(value, key);
      return typeof field === "string" ? field : undefined;
    };
    const id = read("id");
    const pagePath = read("pagePath");
    const anchor = anchorOf(value);
    if (!id || !anchor || pagePath === undefined) return [];
    const messages = Reflect.get(value, "messages");
    const at = Reflect.get(value, "at");
    return [
      {
        id,
        anchor,
        pagePath,
        label: read("label") ?? "",
        messages: typeof messages === "number" && messages > 0 ? messages : 1,
        text: read("text") ?? "",
        at: typeof at === "number" ? at : Date.now(),
        canResolve: Reflect.get(value, "canResolve") === true,
        working: Reflect.get(value, "working") === true,
        unread: Reflect.get(value, "unread") === true,
      },
    ];
  }

  function parseToolbarTheme(value: unknown): ToolbarTheme | null {
    if (typeof value !== "object" || value === null) return null;
    const read = (key: string): string => {
      const field = Reflect.get(value, key);
      return typeof field === "string" ? field : "";
    };
    const theme: ToolbarTheme = {
      fontFamily: read("fontFamily"),
      surface: read("surface"),
      surfaceText: read("surfaceText"),
      barShadow: read("barShadow"),
      tipShadow: read("tipShadow"),
      tipRadius: read("tipRadius"),
      idleText: read("idleText"),
      hoverBg: read("hoverBg"),
      hoverText: read("hoverText"),
      activeBg: read("activeBg"),
      activeText: read("activeText"),
      badgeBg: read("badgeBg"),
      badgeText: read("badgeText"),
      destructive: read("destructive"),
      primary: read("primary"),
      popover: read("popover"),
      avatarBg: read("avatarBg"),
      avatarText: read("avatarText"),
      colorScheme: read("colorScheme") === "dark" ? "dark" : "light",
    };
    return Object.values(theme).some((entry) => entry === "") ? null : theme;
  }

  const embedded = window !== window.top;

  let selectShortcut: PreviewHotkey | null = embedded
    ? null
    : {
        key: PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY,
        ctrl: false,
        shift: false,
        alt: false,
        meta: false,
      };

  let selectMode: PreviewSelectMode = "off";

  let selectBinding: string = PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY;

  function applySelectBinding(binding: string): void {
    if (embedded || binding === "" || binding === selectBinding) return;
    selectBinding = binding;
    const { key, ctrl, shift, alt, meta } = parseHotkey(binding);
    selectShortcut = { key, ctrl, shift, alt, meta };
    toolbar?.update({ selectShortcutLabel: formatForDisplay(binding) });
    void commentsUi?.then((ui) => ui.setSelectShortcut(binding));
  }

  let showLocalToast: ReturnType<typeof mountToast> | null = null;

  function notify(message: string, tone: PreviewToastTone): void {
    if (embedded && parentOrigin) {
      post({ type: "eva-preview-toast", message, tone });
      return;
    }
    showLocalToast ??= mountToast();
    showLocalToast(message, tone);
  }

  function changeSelect(event: PreviewSelectEvent): void {
    if (embedded) {
      post({ type: "eva-preview-toolbar-action", action: "select", event });
      return;
    }
    selectMode = nextPreviewSelectMode(selectMode, event);
    setMode(selectMode !== "off");
    if (event === "shortcut") {
      notify(
        previewCommentModeNotice(selectMode, formatForDisplay(selectBinding)),
        "success",
      );
    }
  }

  function parseSelectHotkey(data: object): PreviewHotkey | null {
    const value = Reflect.get(data, "selectHotkey");
    if (!value || typeof value !== "object") return null;
    const key = Reflect.get(value, "key");
    if (typeof key !== "string" || key === "") return null;
    return {
      key,
      ctrl: Reflect.get(value, "ctrl") === true,
      shift: Reflect.get(value, "shift") === true,
      alt: Reflect.get(value, "alt") === true,
      meta: Reflect.get(value, "meta") === true,
    };
  }

  function copyToClipboard(text: string): Promise<boolean> {
    return navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
  }

  function formatContextForClipboard(
    context: EvaAnnotationContext,
    note: string,
  ): string {
    const lines = note ? [`Feedback: ${note}`, ""] : [];
    lines.push(
      `Element: ${context.selector}`,
      `Page: ${context.pageUrl}`,
      `Path: ${context.fullPath}`,
    );
    if (context.reactComponents.length > 0) {
      lines.push(`React: ${context.reactComponents.join(" > ")}`);
    }
    if (context.textContent) lines.push(`Text: ${context.textContent}`);
    if (context.stylesSummary) lines.push(`Styles: ${context.stylesSummary}`);
    lines.push(`HTML: ${context.outerHTML}`);
    return lines.join("\n");
  }

  function saveScreenshotLocally(): void {
    toolbar?.update({ capturing: true });
    captureViewport()
      .then((dataUrl) => fetch(dataUrl))
      .then((response) => response.blob())
      .then(async (blob) => {
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ [blob.type || "image/png"]: blob }),
          ]);
          notify(PREVIEW_TOAST_COPY.screenshotCopied, "success");
        } catch {
          const link = document.createElement("a");
          link.href = URL.createObjectURL(blob);
          link.download = "preview-screenshot.png";
          link.click();
          URL.revokeObjectURL(link.href);
          notify(PREVIEW_TOAST_COPY.screenshotDownloaded, "success");
        }
      })
      .catch((error) => {
        notify(
          error instanceof Error
            ? error.message
            : "Couldn't render this page as an image",
          "error",
        );
      })
      .finally(() => toolbar?.update({ capturing: false }));
  }

  window.addEventListener("message", (event) => {
    if (!parentOrigin || event.origin !== parentOrigin) return;
    const data = event.data;
    if (!data || typeof data !== "object") return;
    const type = Reflect.get(data, "type");
    if (type === ("eva-preview-annotate-mode" satisfies InboundType)) {
      const active = Reflect.get(data, "active") === true;
      setMode(active);
      return;
    }
    if (type === ("eva-preview-toolbar-drawer-inset" satisfies InboundType)) {
      const inset = Reflect.get(data, "inset");
      toolbar?.update({
        drawerInset: typeof inset === "number" && inset > 0 ? inset : 0,
      });
      return;
    }
    if (type === ("eva-preview-comment-reveal" satisfies InboundType)) {
      const id = Reflect.get(data, "id");
      const anchor = anchorOf(data);
      if (typeof id === "string" && anchor) pins.reveal({ id, anchor });
      return;
    }
    if (type === ("eva-preview-comment-pins" satisfies InboundType)) {
      const raw = Reflect.get(data, "pins");
      pins.set(Array.isArray(raw) ? raw.flatMap(parsePin) : []);
      return;
    }
    if (type === ("eva-preview-annotate-clear" satisfies InboundType)) {
      clearAll();
      return;
    }
    if (type === ("eva-preview-toolbar-state" satisfies InboundType)) {
      const theme = parseToolbarTheme(Reflect.get(data, "theme"));
      if (theme) {
        setOverlayTheme(theme);
        toolbar?.setTheme(theme);
      }
      const count = Reflect.get(data, "commentCount");
      const selectEnabled = Reflect.get(data, "selectEnabled") === true;
      selectShortcut =
        selectEnabled && ownsToolbar
          ? parseSelectHotkey(data)
          : null;
      const label = Reflect.get(data, "selectHotkeyLabel");
      toolbar?.update({
        selectEnabled,
        selectShortcutLabel:
          selectShortcut && typeof label === "string" ? label : "",
        commentsEnabled: Reflect.get(data, "commentsEnabled") === true,
        commentsActive: Reflect.get(data, "commentsActive") === true,
        commentCount: typeof count === "number" ? count : 0,
        sketchEnabled: Reflect.get(data, "sketchEnabled") === true,
        sketchActive: Reflect.get(data, "sketchActive") === true,
      });
      return;
    }
    if (type === ("eva-preview-screenshot-capture" satisfies InboundType)) {
      const requestId = Reflect.get(data, "requestId");
      if (typeof requestId !== "string") return;
      const target = selectedEl;
      const capture =
        Reflect.get(data, "crop") === "selection"
          ? target
            ? captureSelectionSnapshot(target)
            : Promise.reject(new Error("No element selected"))
          : captureViewport();
      void capture
        .then((dataUrl) => {
          post({ type: "eva-preview-screenshot", requestId, dataUrl });
        })
        .catch((error) => {
          post({
            type: "eva-preview-screenshot-error",
            requestId,
            message:
              error instanceof Error
                ? error.message
                : "Couldn't render this page as an image",
          });
        });
      return;
    }
    if (type === ("eva-preview-snapshot-capture" satisfies InboundType)) {
      const requestId = Reflect.get(data, "requestId");
      if (typeof requestId !== "string") return;
      try {
        post({
          type: "eva-preview-snapshot",
          requestId,
          snapshot: collectSnapshot(),
        });
      } catch (error) {
        post({
          type: "eva-preview-snapshot-error",
          requestId,
          message:
            error instanceof Error
              ? error.message
              : "Couldn't snapshot this page",
        });
      }
      return;
    }
    if (type === ("eva-preview-webmcp-list" satisfies InboundType)) {
      const requestId = Reflect.get(data, "requestId");
      if (typeof requestId !== "string") return;
      void collectWebMcp()
        .then((discovery) => {
          post({
            type: "eva-preview-webmcp-tools",
            requestId,
            origin: discovery.origin,
            implementation: discovery.implementation,
            tools: discovery.tools,
          });
        })
        .catch((error) => {
          post({
            type: "eva-preview-webmcp-error",
            requestId,
            message:
              error instanceof Error
                ? error.message
                : "Couldn't list page tools",
          });
        });
      return;
    }
    if (type === ("eva-preview-webmcp-invoke" satisfies InboundType)) {
      const requestId = Reflect.get(data, "requestId");
      const name = normalizeToolName(Reflect.get(data, "name"));
      if (typeof requestId !== "string" || !name) return;
      const args = asInvokeArgs(Reflect.get(data, "arguments"));
      if (!args) {
        post({
          type: "eva-preview-webmcp-error",
          requestId,
          message: "WebMCP arguments must be a JSON object",
        });
        return;
      }
      void invokeWebMcp(name, args)
        .then((result) => {
          post({
            type: "eva-preview-webmcp-result",
            requestId,
            name,
            result: serializeToolResult(result),
          });
        })
        .catch((error) => {
          post({
            type: "eva-preview-webmcp-error",
            requestId,
            message:
              error instanceof Error
                ? error.message
                : "The page-declared WebMCP tool failed",
          });
        });
    }
  });

  document.addEventListener("mousemove", onMouseMove, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("keydown", onKeyDown, true);
  window.addEventListener("scroll", onScrollOrResize, true);
  window.addEventListener("resize", onScrollOrResize);

  const ownsToolbar =
    window === window.top ||
    (window.parent === window.top && parentOrigin !== window.location.origin);
  if (ownsToolbar) {
    toolbar = mountToolbar(
      {
        select: () => changeSelect("button"),
        comments: () => {
          if (embedded) {
            post({ type: "eva-preview-toolbar-action", action: "comments" });
            return;
          }
          void commentsUiReady().then((ui) => {
            if (ui.isDrawerOpen()) ui.closeDrawer();
            else openDrawer();
          });
        },
        freeze: () => setFrozen(!frozen),
        sketch: () =>
          post({ type: "eva-preview-toolbar-action", action: "sketch" }),
        screenshot: () => {
          if (embedded) {
            post({ type: "eva-preview-toolbar-action", action: "screenshot" });
          } else {
            saveScreenshotLocally();
          }
        },
      },
      {
        selectEnabled: !embedded,
        selectShortcutLabel: embedded
          ? ""
          : PREVIEW_SELECT_ELEMENT_DEFAULT_HOTKEY,
      },
    );
  }

  function openDrawer(focusId?: string): void {
    if (!evaSession) return;
    void commentsUiReady().then((ui) => {
      ui.openDrawer(focusId);
      toolbar?.update({ commentsActive: true });
    });
  }

  function viewComment({ id, pagePath, anchor }: PreviewCommentsUiTarget): void {
    if (previewPagePathname(pagePath) !== previewPagePathname(window.location.pathname)) {
      openPageWithDrawer(pagePath, id);
      return;
    }
    if (anchor) pins.reveal({ id, anchor });
  }

  const PINS_POLL_MS = 5_000;
  let pendingReveal: string | null = null;

  function revealComment({ id, anchor }: EvaComment): void {
    if (anchor) pins.reveal({ id, anchor });
  }

  function showComments(comments: EvaComment[]): void {
    pins.set(
      comments.flatMap((comment) =>
        comment.resolved === null && comment.anchor
          ? [
              {
                id: comment.id,
                anchor: comment.anchor,
                label: comment.author,
                pagePath: comment.pagePath,
                messages: previewThreadMessageCount(comment),
                text: comment.feedback,
                at: comment.timestamp,
                canResolve: comment.kind === "message",
                working: comment.reply?.status === "working",
                unread: comment.unread,
              },
            ]
          : [],
      ),
    );
    const reveal = comments.find((comment) => comment.id === pendingReveal);
    if (reveal) {
      pendingReveal = null;
      revealComment(reveal);
    }
  }

  function pollComments(session: EvaSession): void {
    if (document.hidden) return;
    listComments(session).then(
      ({ comments, selectShortcut: binding }) => {
        applySelectBinding(binding);
        showComments(comments);
        toolbar?.update({
          commentCount: comments.filter((c) => c.resolved === null).length,
        });
      },
      () => {},
    );
  }

  if (ownsToolbar && !embedded) {
    void loadEvaSession().then((session) => {
      if (!session) return;
      evaSession = session;
      toolbar?.update({ commentsEnabled: true });
      const reopen = takeReopen();
      pendingReveal = reopen?.reveal ?? null;
      if (reopen) openDrawer();
      pollComments(session);
      window.setInterval(() => pollComments(session), PINS_POLL_MS);
    });
  }

  post({ type: "eva-preview-annotate-ready" });
}
