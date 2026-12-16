# Vite 8.4.4 and inlineChunks

- Web: Vite `^8.4.1` → `^8.4.4` (Rolldown ~1.5). Turns on stable `build.rolldownOptions.output.codeSplitting.inlineChunks` with `maxSize: 10 KiB`.
- Temporary `minimumReleaseAgeExclude` entries for `vite`, `rolldown`, `@rolldown/*`, and `postcss` (drop after 2026-12-22).
- Prod build: fewer JS chunks and fewer landing JS requests; total raw/gzip JS size up because inlining duplicates small common chunks.
