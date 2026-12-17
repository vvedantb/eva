# Preview comments drawer: wider, resizable, never over the toolbar

- The drawer opens at 400px (was 320px). Drag its left edge between 280px and 640px, capped at 62% of the preview. Each browser remembers the width.
- The web drawer uses `react-resizable-panels`. The injected drawer has the same handle, limits and arrow-key steps. `@eva/shared/previewOverlay` holds the limits.
- The preview toolbar keeps left of an open drawer, on web and on a direct link. The web drawer sends its width to the page with `eva-preview-toolbar-drawer-inset`.
- The injected overlays take their z-index from `PREVIEW_OVERLAY_Z`, with the toolbar on top.
- Phone: the comments sheet opens at 85% of the screen, and its list or thread fills the sheet.
- Select-element mode shows the comment pin as the cursor, with the hotspot on its point. `PREVIEW_PIN` holds the pin size and colours for both the pins and the cursor.
