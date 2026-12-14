# Soft fills use `bg-surface-secondary`, no more `muted` remap

- Renamed every `bg-muted`, `fill-muted` and `border-muted` class in `apps/web` and the Chrome extension to `*-surface-secondary` (304 classes, 190 files). The colour is the same: eva already pointed `muted` at `--surface-secondary`
- Removed the `--color-muted` and `--text-color-muted` overrides, so `muted` is the package's grey again
- Updated `docs/eva-ui.md` and the `.bg-muted` selectors in `scripts/preview-parity.mjs`
- Removed the duplicate `tabs.css` import (the package tokens already bring it) and the decision records about the deleted `packages/ui`
