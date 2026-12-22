# App logos come from each codebase's favicon

## Before
- An app showed a logo only after someone uploaded one (`githubRepos.generateLogoUploadUrl` / `setLogo`). Otherwise it showed a letter tile.

## After
- `_githubRepos/logoSync.ts` `syncLogo` reads the app's favicon at its base branch and stores it in `githubRepos.logoStorageId`. It tries icons declared by `<link rel="icon">` in the app's `index.html`, then common paths (`public/favicon.svg`, `app/icon.png`, `src/app/favicon.ico`, `static/favicon.png` …) under the app root, then at the repo root. No favicon clears the logo, so the letter tile shows.
- Sync runs on connect (`insertRepo`, `upsert`), on a base-branch change, on a push to the base branch that touches a favicon or `index.html` (`touchedLogo` in `handlePushToBaseBranch`), and from "Refresh from codebase" in app settings on web and phone (`githubRepos.refreshLogo`).
- Idempotent: equal SHA-256 to the stored file is a no-op.
- Upload is gone: `generateLogoUploadUrl`, `setLogo`, `useRepoLogoUpload` and the "Set logo" / "Remove logo" card menu items. Team logos keep their upload.
- All logo URLs resolve through one helper, `resolveLogoUrl` in `_githubRepos/logo.ts`.
- Phone `RepoLogo` tries `Image`, then `SvgUri` (react-native-svg) when `Image` fails, then the fallback, because `Image` cannot decode SVG.

## Decisions
- Favicon only, no upload override (user's call).
- Reused `logoStorageId` instead of a new field, so no schema migration. After deploy, run `_githubRepos/logo:syncAllLogos` once to replace old uploads with favicons.
- Rejected: rasterising SVG/ICO on the backend; it needs a native image dependency.

## Follow-ups
- Check SVG and ICO favicons on a real iOS and Android device.
