# App icons in monorepos and Expo apps

## Before

- Eva looked for an icon only at fixed paths in the app's root directory and the repo root.
- A monorepo with its icon in `apps/web`, `apps/mobile`, `web` or `site`, or an Expo app with `assets/icon.png`, had no logo.
- A repo without the configured base branch (`staging` by default) lost its logo, because every file read as missing.

## After

- Eva also looks in those four sub-apps, reads each one's `index.html`, and knows the Expo `assets/` paths.
- When the configured branch is missing or has no icon, Eva looks on the repo's default branch before it clears the logo.
- `_githubRepos/logo:syncAllLogos` resyncs every connected repo once; pass `teamId` to limit it.

## Decisions

- The root directory's own icon wins, then its sub-apps, then the repo root. With a root directory set, sub-apps of the repo root are not searched: they belong to other apps.
- One file listing per branch, so only files that exist are read. A truncated listing falls back to trying each path.

## Follow-ups

- A push to the default branch does not resync a repo whose configured branch is missing.
- Run `syncAllLogos` once in production after the deploy.
