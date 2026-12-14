## Docs and tool pages: first-load shift audit (CPU 20x, Convex replies +300 ms) - 2026-12-14

- Measured with a CDP script: `Emulation.setCPUThrottlingRate` 20, every Convex WebSocket message delayed 300 ms, screencast frames plus a `layout-shift` observer. A full reload at 20x never left the boot splash in dev mode, so "cold" is an in-app visit with no cached data and "warm" is a return visit.
- Doc page: the "On this page" outline was built from the DOM a frame after paint, so the doc text painted full width, then moved right 232 px (CLS 0.088). `FloatingToc` now builds the outline from the markdown (`markdownTocItems` in `tocUtils`), so it paints with the doc text, and the outline no longer fades in on first paint.
- Automations hub and run view: the centred column moved 5 px left when late data made the page scroll. eva's `PageWrapper` has a new opt-in `stableScrollbarGutter` prop that sets `scrollbar-gutter: stable` on the body scroller; both pages use it.
- No shift: docs list (global and app), artifacts, reviews (global, app and a PR), Manager Ave on a direct load.
- Not fixed: going from Home to Manager Ave moves the page 264 px left when the Home side panel closes; that is the sidebar (other task). Other `PageWrapper` pages (settings, stats) may have the same 5 px nudge; they keep the old behaviour.
- The phone has no outline or centred scroll column on these pages, so it needs no change.
