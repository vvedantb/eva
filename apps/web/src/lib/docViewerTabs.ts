/** Kept apart from `search-params` so light bundles (the direct-link comment UI) can build doc links. */
const docViewerTabs = ["content", "html", "recap", "summary"] as const;
export type DocViewerTab = (typeof docViewerTabs)[number];

export function isDocViewerTab(s: string): s is DocViewerTab {
  return docViewerTabs.some((tab) => tab === s);
}

export const DOC_VIEWER_DEFAULT_TAB: DocViewerTab = "content";
