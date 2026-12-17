import type { PreviewToastTone } from "@eva/shared/previewFrameMessages";
import { applyTheme, getTheme } from "./theme";

/** Sonner's default duration, so a direct link times out like Eva's toasts. */
const TOAST_MS = 4000;

const STYLES = `
:host { all: initial; position: fixed; top: 16px; right: 16px; z-index: 2147483647; font: 14px/1.375 var(--font); pointer-events: none; }
.toast { display: flex; align-items: center; gap: 8px; max-width: 356px; box-sizing: border-box; padding: 12px 16px; border-radius: 8px; background: var(--surface); color: var(--surface-text); box-shadow: var(--tip-shadow); -webkit-backdrop-filter: blur(12px); backdrop-filter: blur(12px); transition: opacity 150ms ease, transform 200ms cubic-bezier(0.2, 0, 0, 1); }
.toast[data-state="hidden"] { opacity: 0; transform: translateY(-8px); }
.toast[data-tone="error"] { color: var(--destructive); }
@media (prefers-reduced-motion: reduce) { .toast { transition: none; } }
`;

/**
 * A one-slot toast for a direct sandbox link, where Eva's toaster is absent.
 * It sits where Eva's toaster does (top right) and reads the toolbar theme.
 */
export function mountToast(): (message: string, tone: PreviewToastTone) => void {
  let host: HTMLElement | null = null;
  let toast: HTMLDivElement | null = null;
  let timer = 0;

  function ensure(): HTMLDivElement {
    if (host && toast) {
      if (!host.isConnected) document.documentElement.appendChild(host);
      return toast;
    }
    host = document.createElement("div");
    host.setAttribute("data-eva-annotate-overlay", "1");
    const shadow = host.attachShadow({ mode: "open" });
    const style = document.createElement("style");
    style.textContent = STYLES;
    toast = document.createElement("div");
    toast.className = "toast";
    toast.setAttribute("role", "status");
    toast.setAttribute("aria-live", "polite");
    toast.dataset.state = "hidden";
    shadow.append(style, toast);
    document.documentElement.appendChild(host);
    return toast;
  }

  return (message, tone) => {
    const element = ensure();
    if (host) applyTheme(host, getTheme());
    element.textContent = message;
    element.dataset.tone = tone;
    void element.offsetWidth;
    element.dataset.state = "shown";
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      element.dataset.state = "hidden";
    }, TOAST_MS);
  };
}
