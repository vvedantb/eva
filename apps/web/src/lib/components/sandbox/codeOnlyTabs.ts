const CODE_ONLY_TABS: ReadonlySet<string> = new Set([
  "preview",
  "browser",
  "review",
  "computer",
  "editor",
  "files",
]);

/** A tab that shows an app or its code. A project's own chat and a chat on a computer itself have neither. */
export function isCodeOnlyTab(tab: string): boolean {
  return CODE_ONLY_TABS.has(tab);
}
