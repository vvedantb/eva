# Main's CI check passes again: lint, knip and design-check

## Before

- `pnpm lint` failed on 7 comments that the no-comments rule rejects (preview comments embed, shared comments API, annotation script).
- `pnpm deadcode` (knip) failed: 76 unused exports, 25 unused types, 4 duplicate exports and a falsely unused `@tanstack/hotkeys`.
- `design-check` failed on a raw `rounded-lg` in `PreviewCommentPage`.

## After

- The 7 comments are gone, and `PreviewCommentPage` uses `rounded-control`.
- Knip removed `export` where nothing imports a symbol. Symbols that were then fully dead were deleted (`StopConfirmDialog`, `SandboxNotStartedRail`, `SandboxPanelToggleButton.tsx`, `NeedsYouMark` and others), along with doc comments left on symbols that are no longer exported.
- The duplicate aliases `extractPrNumberFromUrl`, `routedSourceKindValidator`, `chatTurnEntityIdValidator` and `PREVIEW_COMMENTS_TTL_SECONDS` are gone. Callers use the canonical names.
- `knip.json` now scans `preview-annotation-src`, so its `@tanstack/hotkeys` import counts.

## Decisions

- Build scripts import `embedPortalTarget`, `BENCH_PINS` and `evaPreviewAnnotationScript` by name, so they keep `export` with a `@public` tag instead of being deleted.
