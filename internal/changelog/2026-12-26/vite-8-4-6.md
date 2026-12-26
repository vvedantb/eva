# Vite 8.4.6 and Rolldown 1.6.0

## Before

- The web app declared Vite `^8.4.4`, which resolved to 8.4.4 with Rolldown 1.5.1.

## After

- The web app declares Vite `^8.4.6`, which resolves to 8.4.6 with Rolldown 1.6.0.
- Temporary `minimumReleaseAgeExclude` entries for `vite`, `rolldown`, `@rolldown/*` and `@oxc-project/types` (drop after 2026-12-31).
