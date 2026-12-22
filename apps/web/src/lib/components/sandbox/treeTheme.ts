import type { CSSProperties } from "react";

export const treeThemeVars: CSSProperties & Record<`--${string}`, string> = {
  "--trees-bg-override": "var(--background)",
  "--trees-fg-override": "var(--foreground)",
  "--trees-fg-muted-override": "var(--muted)",
  "--trees-bg-muted-override": "var(--surface-secondary)",
  "--trees-border-color-override": "var(--border)",
  "--trees-accent-override": "var(--accent)",
  "--trees-focus-ring-color-override": "transparent",
  "--trees-focus-ring-width-override": "0px",
  "--trees-selected-focused-border-color-override": "transparent",
  "--trees-selected-bg-override": "var(--surface-secondary)",
  "--trees-font-family-override": "var(--font-sans)",
};

/**
 * Passed as the tree's `unsafeCSS`. Its built-in search field otherwise draws a
 * hard-coded 2px focus ring; this makes it focus like the app's own inputs —
 * the 1px border darkens and nothing else.
 */
export const TREE_UNSAFE_CSS = `
  [data-file-tree-search-input]:focus-visible,
  [data-file-tree-search-input][data-file-tree-search-input-fake-focus="true"] {
    outline: none;
    border-color: color-mix(in oklab, var(--focus) 50%, transparent);
  }
`;
