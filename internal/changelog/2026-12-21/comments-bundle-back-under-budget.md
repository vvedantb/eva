# Preview comments bundle back under its size budget

## Before
- After the bump to `@vvedantb/ui` 1.0.1 the comments bundle was 312 KiB gzip, over its 305 KiB budget, and the backend benchmark failed on main.
- The kit now loads artifact renderers and motion features with `import()`. The comments bundle is one file, so esbuild kept unused code around each target.

## After
- The bundle is 302 KiB gzip.

## Decisions
- The first build pass treats every `import()` in the kit as external. If one is really used, the build still falls back to the full graph.
- Motion features load statically in this bundle only.
- The budget stays at 305 KiB.
