# Phone new session: the web's drifting aurora behind the composer

- The web added Eva's aurora to the new session page in #1506 (blue, purple and teal blobs, each drifting on its own path); the phone did not get it. `EvaAurora` (apps/mobile/src/ui/EvaAurora.tsx) draws the same three blobs with SVG radial gradients and moves them with Reanimated, transforms only, on the UI thread.
- Colours live in `@eva/shared` (`EVA_AURORA`, the web `--eva-brand-purple`, `--eva-brand-blue` and `--chart-5`), with the web's 22% centre, keyframes and 7 s / 9 s paces. Positions and size are the phone's (75% of the width; blue top right, purple left, teal low right), so all three show on a tall screen.
- As the web, only "Disable page animations" (the `disablePageMotion` flag) stills the blobs; the system Reduce Motion does not.
