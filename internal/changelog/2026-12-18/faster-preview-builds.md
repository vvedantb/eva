# Faster preview builds

The preview comments build skips unchanged inputs, bundles only requested Tabler icons and works on Windows. Run `node scripts/build-comments-ui.mjs --force` from packages/backend to rebuild from scratch.

The annotation, callback and benchmark builds reuse incremental TypeScript checks. Annotation variants build in parallel.

Full rebuilds compile Tailwind alongside JavaScript and skip unused dependencies. If any skipped import survives bundling, esbuild reruns with the full dependency graph.
