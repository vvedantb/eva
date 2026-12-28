# CI checks the release age exceptions

## Before

- `minimumReleaseAgeExclude` in `pnpm-workspace.yaml` kept exceptions that were no longer needed.
- Most entries had no expiry date, and nothing checked them.
- Eva used `@vvedantb/config` 0.30.5.

## After

- Eva uses `@vvedantb/config` 0.34.0.
- Each entry says that it is permanent or gives the date to remove it. One permanent `@vvedantb/*` entry covers the first-party packages.
- The entries for `@vitejs/plugin-react`, `oxc-transform-react`, the Claude Agent SDK and `@vercel/sandbox` are gone. Their installed versions are more than 7 days old.
- The CI Check job fails when an entry has no such comment or its date has passed. Remove the expired entry to fix it.
