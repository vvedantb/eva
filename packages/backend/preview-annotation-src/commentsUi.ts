import {
  PREVIEW_COMMENTS_UI_GLOBAL,
  PREVIEW_COMMENTS_UI_PATH,
  type PreviewCommentsUi,
  type PreviewCommentsUiModule,
} from "@eva/shared/previewCommentsUi";

const REOPEN_KEY = "eva-preview-comments-reopen";
const REVEAL_KEY = "eva-preview-comments-reveal";

function loadedModule(): PreviewCommentsUiModule | null {
  const module: PreviewCommentsUiModule | undefined = Reflect.get(
    window,
    PREVIEW_COMMENTS_UI_GLOBAL,
  );
  return typeof module?.mount === "function" ? module : null;
}

/**
 * Loads Eva's comment UI bundle from the proxy (once, on first use) and
 * mounts it. The card, drawer and thread popover then come from the same
 * React components as Eva's Preview tab.
 */
export function loadCommentsUi(
  options: Parameters<PreviewCommentsUiModule["mount"]>[0],
): Promise<PreviewCommentsUi> {
  return new Promise<PreviewCommentsUiModule>((resolve, reject) => {
    const loaded = loadedModule();
    if (loaded) {
      resolve(loaded);
      return;
    }
    const script = document.createElement("script");
    script.src = PREVIEW_COMMENTS_UI_PATH;
    script.setAttribute("data-eva-annotate-overlay", "1");
    script.onload = () => {
      const module = loadedModule();
      if (module) resolve(module);
      else reject(new Error("Eva's comment UI did not start"));
    };
    script.onerror = () => reject(new Error("Eva's comment UI did not load"));
    document.documentElement.appendChild(script);
  }).then((module) => module.mount(options));
}

/**
 * What a page link saved before the page loaded, read once: whether to reopen
 * the drawer, and the comment a View should reveal on the new page.
 */
export function takeReopen(): { reveal: string | null } | null {
  try {
    const reopen = window.sessionStorage.getItem(REOPEN_KEY);
    const reveal = window.sessionStorage.getItem(REVEAL_KEY);
    window.sessionStorage.removeItem(REOPEN_KEY);
    window.sessionStorage.removeItem(REVEAL_KEY);
    return reopen ? { reveal } : null;
  } catch {
    return null;
  }
}

/** Loads `path` and reopens the drawer there, revealing `reveal` if set. */
export function openPageWithDrawer(path: string, reveal: string | null): void {
  try {
    window.sessionStorage.setItem(REOPEN_KEY, "1");
    if (reveal) window.sessionStorage.setItem(REVEAL_KEY, reveal);
  } catch {
  }
  window.location.assign(path);
}
