import { PREVIEW_OVERLAY_Z } from "@eva/shared/previewOverlay";
import type { PickerItem } from "@eva/shared/mentionPicker";
import { applyTheme, getTheme, SCROLLBAR_CSS } from "./theme";
import { attachmentTray, TRAY_CSS } from "./attachmentTray";
import { MENTION_CSS, mentionList } from "./mentionList";

export interface SelectionCard {
  reposition(rect: Rect): void;
  close(): void;
}

interface Rect {
  top: number;
  left: number;
  width: number;
  height: number;
}

const CARD_WIDTH_PX = 320;
const GUTTER_PX = 16;
const GAP_PX = 8;

const STYLES = `${SCROLLBAR_CSS}${TRAY_CSS}${MENTION_CSS}
:host { all: initial; position: fixed; z-index: ${PREVIEW_OVERLAY_Z.commentCard}; font: 16px/24px var(--font); letter-spacing: -0.02em; }
.card { box-sizing: border-box; width: min(${CARD_WIDTH_PX}px, calc(100vw - ${GUTTER_PX * 2}px)); padding: 12px; border-radius: var(--tip-radius); background: var(--popover); color: var(--surface-text); box-shadow: var(--bar-shadow); opacity: 0; transform: scale(0.96); transition: opacity 160ms ease-out, transform 160ms cubic-bezier(0.2, 0.9, 0.3, 1); }
.card.in { opacity: 1; transform: none; }
textarea { all: unset; box-sizing: border-box; display: block; width: 100%; min-height: 80px; padding: 10px 14px; border: 1px solid var(--input-border); border-radius: 10px; background: var(--input-bg); color: var(--surface-text); font: 14px/20px var(--font); letter-spacing: 0; white-space: pre-wrap; resize: none; }
textarea::placeholder { color: var(--idle-text); }
textarea:focus-visible { border-color: var(--focus-border); outline: none; }
.actions .plus { margin-right: auto; }
.field { position: relative; }
.error { margin: 8px 0 0; font-size: 12px; line-height: 16px; color: var(--destructive); }
.error[hidden] { display: none; }
.actions { display: flex; align-items: center; justify-content: flex-end; gap: 8px; margin-top: 8px; }
button { all: unset; box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 8px; height: 32px; padding: 0 12px; border-radius: 999px; cursor: pointer; font-size: 12px; line-height: 16px; font-weight: 500; letter-spacing: -0.02em; white-space: nowrap; color: var(--idle-text); transition: transform 120ms ease; }
button:hover { background: var(--hover-bg); color: var(--hover-text); }
button:active { transform: scale(0.96); }
button:focus-visible { outline: 2px solid var(--active-text); outline-offset: 2px; }
button.primary { background: var(--primary); color: var(--primary-text); }
button.primary:hover { background: var(--primary); opacity: 0.9; color: var(--primary-text); }
button:disabled { opacity: 0.45; cursor: default; pointer-events: none; }
button svg { width: 14px; height: 14px; fill: none; stroke: currentColor; stroke-width: 2; stroke-linecap: round; stroke-linejoin: round; }
`;

function div(className: string): HTMLDivElement {
  const element = document.createElement("div");
  element.className = className;
  return element;
}

export function openSelectionCard({
  rect,
  placeholder,
  submitLabel,
  requireNote,
  draft: refill,
  acceptsFiles,
  people,
  onSubmit,
  onCancel,
}: {
  rect: Rect;
  placeholder: string;
  submitLabel: string;
  requireNote: boolean;
  draft?: { note: string; files: File[]; error: string };
  acceptsFiles: boolean;
  people: Promise<PickerItem[]> | null;
  onSubmit: (note: string, files: File[]) => Promise<string | null>;
  onCancel: () => void;
}): SelectionCard {
  const host = document.createElement("div");
  host.setAttribute("data-eva-annotate-overlay", "1");
  applyTheme(host, getTheme());
  const shadow = host.attachShadow({ mode: "open" });
  const style = document.createElement("style");
  style.textContent = STYLES;

  const card = div("card");

  const fieldWrap = div("field");
  const field = document.createElement("textarea");
  field.placeholder = placeholder;
  field.setAttribute("aria-label", placeholder);
  const mentions = mentionList(field, people, () => syncEnabled());
  fieldWrap.append(field, mentions.list);
  const tray = acceptsFiles
    ? attachmentTray({
        field,
        dropZone: card,
        onChange: () => reposition(lastRect),
        onError: showError,
      })
    : null;
  if (tray) card.appendChild(tray.strip);
  card.appendChild(fieldWrap);

  const error = document.createElement("p");
  error.className = "error";
  error.textContent = refill?.error ?? "";
  error.hidden = !refill;
  const actions = div("actions");
  if (tray) actions.appendChild(tray.plus);
  const cancel = document.createElement("button");
  cancel.type = "button";
  cancel.textContent = "Cancel";
  const submitButton = document.createElement("button");
  submitButton.type = "button";
  submitButton.className = "primary";
  submitButton.textContent = submitLabel;
  actions.append(cancel, submitButton);
  card.append(error, actions);
  shadow.append(style, card);

  mentions.load(refill?.note ?? "");

  function syncEnabled(): void {
    submitButton.disabled = requireNote && field.value.trim() === "";
  }
  syncEnabled();
  field.addEventListener("input", syncEnabled);

  let lastRect = rect;
  function reposition(next: Rect): void {
    lastRect = next;
    const width = card.offsetWidth;
    const height = card.offsetHeight;
    const maxLeft = window.innerWidth - width - GUTTER_PX;
    const left = Math.min(Math.max(GUTTER_PX, next.left), Math.max(GUTTER_PX, maxLeft));
    const below = next.top + next.height + GAP_PX;
    const above = next.top - height - GAP_PX;
    const fitsBelow = below + height <= window.innerHeight - GAP_PX;
    const top = fitsBelow
      ? below
      : above >= GAP_PX
        ? above
        : Math.max(GAP_PX, window.innerHeight - height - GAP_PX);
    host.style.left = `${left}px`;
    host.style.top = `${top}px`;
  }

  function showError(message: string): void {
    error.textContent = message;
    error.hidden = false;
    reposition(lastRect);
  }
  if (tray && refill) tray.add(refill.files);

  let done = false;
  function finish(): void {
    if (done) return;
    done = true;
    tray?.clear();
    host.remove();
  }
  function submit(): void {
    if (done || submitButton.disabled) return;
    submitButton.disabled = true;
    tray?.lock(true);
    error.hidden = true;
    void onSubmit(mentions.note(), tray?.files() ?? []).then((message) => {
      tray?.lock(false);
      if (message === null) {
        finish();
        return;
      }
      showError(message);
      syncEnabled();
    });
  }
  cancel.addEventListener("click", () => {
    finish();
    onCancel();
  });
  submitButton.addEventListener("click", submit);
  for (const type of ["keydown", "keyup", "keypress"]) {
    shadow.addEventListener(type, (event) => event.stopPropagation());
  }
  field.addEventListener("keydown", (event) => {
    if (mentions.keydown(event)) return;
    if (event.key === "Escape") {
      event.preventDefault();
      finish();
      onCancel();
      return;
    }
    if (event.key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      submit();
    }
  });

  document.documentElement.appendChild(host);
  reposition(rect);
  field.focus();
  window.requestAnimationFrame(() => card.classList.add("in"));

  return {
    reposition,
    close: finish,
  };
}
