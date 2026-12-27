# Show monorepo app names on the phone

## Before

- A split monorepo app (for example `apps/vmem` under repo `v`) showed as the GitHub repo name, `v`, not the app name, `vmem`.

## After

- Mobile uses the shared `repoDisplayLabel` and `appLeafName`, the same as web.
- `appLeafName` ignores a blank root directory and trailing slashes.
