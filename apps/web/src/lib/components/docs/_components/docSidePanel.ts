export const DOC_SIDE_PANEL_CLASS =
  "flex h-full min-h-0 flex-col border-border bg-background max-md:absolute max-md:inset-0 max-md:z-20 md:w-80 md:shrink-0 md:border-l";

export type DocSidePanel = "history" | "suggestions" | null;

export function toggleDocSidePanel(
  current: DocSidePanel,
  panel: Exclude<DocSidePanel, null>,
): DocSidePanel {
  return current === panel ? null : panel;
}
