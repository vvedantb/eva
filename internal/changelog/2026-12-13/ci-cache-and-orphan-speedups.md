# CI skips redundant cache saves, orphan sleeps and idle apk-compat setup

## Before

- Backend contract tests killed only the `setsid` bash pid. Its `sleep 300` child lived on, and the runner waited about 8 s to end 5 orphan processes.
- `actions/cache@v4` ran a post step on every exact hit, about 8 s of silent work, and exact-hit runs never re-saved the store. About 12 packages downloaded on every run.
- `apk-compat` restored the pnpm store (10 to 16 s) on every pull request, even when the script skipped.

## After

- `killTree` (`packages/backend/tests/_helpers/killTree.ts`) kills the whole process group, then the pid. Both contract tests use it. No assertion changed.
- `ci-app.yml` restores with `actions/cache/restore@v4` and saves with `actions/cache/save@v4` only on a push to `main` after a non-exact restore. Pull requests never save.
- The store key is now `pnpm-store-v2-...`, so the next `main` run saves a complete store. `ci.yml` uses the same key.
- Root `.npmrc` sets `prefer-offline=true`. The default install adds `--prefer-offline`. The linker stays default.
- `apk-compat` detects a backend change first, with the same paths as `check-apk-compat.sh`. It skips pnpm, Node, store restore and the script when nothing changed.

## Decisions

- `cache_node_modules` stays off for pnpm: the workflow comment records that restore took longer than a warm install.
- `node-linker=hoisted` rejected: too invasive.

## Follow-ups

- Measure the first PR run after the next `main` save, which fills the v2 cache. The first PR before it restores nothing.
- Backend tests were not run locally (Bun is not installed in this environment). Confirm that CI logs no orphan `sleep` processes.
