# Vite 8.4.4 and inlineChunks

- Web: Vite `^8.4.1` → `^8.4.4` (Rolldown ~1.5). Turns on stable `build.rolldownOptions.output.codeSplitting.inlineChunks` with `maxSize: 5 KiB` and `maxDuplicatedSize: 2 KiB` (tuned down from 10 KiB to limit duplicated bytes).
- Temporary `minimumReleaseAgeExclude` entries for `vite`, `rolldown`, `@rolldown/*`, and `postcss` (drop after 2026-12-22).
- Under Fast 4G throttling, landing JS requests and load event improve; gzip JS grows about 3.5% versus main.
