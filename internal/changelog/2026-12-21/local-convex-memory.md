# Local Convex uses 0.6 GB in sandboxes instead of 12 GB

- `convexLocalBackend.ts` pins the 21 December 2026 backend build. The old pin (14 July) existed because Amazon Linux sandboxes have glibc 2.34; Ubuntu sandboxes have 2.43. The launch script now reads the glibc version and keeps the July build only below 2.35.
- Measured on Eva's 2.9 GB seeded database with functions pushed: 12.6 GB peak before, 0.57 GB after.
- The script runs on every sandbox start and resume, and the pin marker no longer matches, so existing sessions get the new build on their next start. If the download fails, glibc 2.35+ sandboxes start with the cached build.
- Eva's snapshot build deletes `packages/backend/.convex/local` first. The base image's copy of the data stayed in the file as tables marked for deletion (1.39 GB of 2.07 GB).
- The seed run stops waiting for the first functions push when an auth env var is missing, because only the seed commands can set it.
