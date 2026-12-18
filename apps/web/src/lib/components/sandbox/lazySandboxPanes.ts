import { lazyWithPreload } from "@/lib/lazyWithPreload";

export const LazyPrPanel = lazyWithPreload(() =>
  import("./PrPanel").then((m) => m.PrPanel),
);

export const LazyFilesPanel = lazyWithPreload(() =>
  import("@/routes/_repo/$owner/$repo/sessions/FilesPanel").then(
    (m) => m.FilesPanel,
  ),
);

export const LazySessionDocumentsPanel = lazyWithPreload(() =>
  import("@/lib/components/docs/SessionDocumentsPanel").then(
    (m) => m.SessionDocumentsPanel,
  ),
);

export const LazySessionArtifactsPanel = lazyWithPreload(() =>
  import("@/lib/components/artifacts/SessionArtifactsPanel").then(
    (m) => m.SessionArtifactsPanel,
  ),
);

export const LazyTerminalPanel = lazyWithPreload(() =>
  import("@/routes/_repo/$owner/$repo/sessions/TerminalPanel").then(
    (m) => m.TerminalPanel,
  ),
);

const TAB_PRELOADS: Partial<Record<string, () => Promise<object>>> = {
  review: LazyPrPanel.preload,
  files: LazyFilesPanel.preload,
  documents: LazySessionDocumentsPanel.preload,
  artifacts: LazySessionArtifactsPanel.preload,
};

export function preloadSandboxTab(tab: string): void {
  void TAB_PRELOADS[tab]?.();
}
