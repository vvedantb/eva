import { useRouterState } from "@tanstack/react-router";

export function useDevPreviewSearchKey(): string {
  return useRouterState({
    select: (state) => state.location.searchStr,
  });
}

function isWelcomeSetupSearch(searchStr: string): boolean {
  const params = new URLSearchParams(searchStr);
  return params.has("welcome-setup") || params.get("welcomeSetup") === "true";
}

function isChangelogSearch(searchStr: string): boolean {
  const params = new URLSearchParams(searchStr);
  return params.has("changelog") || params.get("changelogPreview") === "true";
}

export function useDevWelcomeSetupPreview(): boolean {
  const searchStr = useDevPreviewSearchKey();
  if (!import.meta.env.DEV) return false;
  return isWelcomeSetupSearch(searchStr);
}

export function useDevChangelogPreview(): boolean {
  const searchStr = useDevPreviewSearchKey();
  if (!import.meta.env.DEV) return false;
  return isChangelogSearch(searchStr);
}
