# Preview comments drawer: drag the header to move it

- The person drags the drawer header (list or thread) to move the drawer anywhere inside the preview. It follows the pointer 1:1, stays whole inside the preview and keeps its place per browser.
- The offset from the top-right default lives in `clampPreviewCommentsDrawerOffset` in `@eva/shared/previewOverlay`. The width and height handles still resize it. The toolbar keeps left of the drawer only while the drawer sits on the right edge.
- The injected script has no drawer copy: it loads the embed, so the web preview and the phone browser both get the change.
