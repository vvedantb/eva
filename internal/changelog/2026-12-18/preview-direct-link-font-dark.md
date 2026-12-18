# Preview direct links: Eva's font and dark mode

- The toolbar, pins and comment UI on a direct link now use Inter. The page gets an `@font-face` for "Eva Inter" (`ensurePreviewFontFace` in `@eva/shared/previewOverlay`), because a shadow root cannot declare fonts and a unique name cannot change the page's own fonts.
- Dark mode: the comment UI's CSS now maps `:root` to `.eva-root`, the element that carries `dark`. Before, Tailwind's colour variables resolved on the shadow host, so the drawer stayed light while the tab pills went dark.
- The toolbar's dark fallback is now measured with plain `dark` (Eva's system dark), not `dark neutral`, so it matches the drawer.
