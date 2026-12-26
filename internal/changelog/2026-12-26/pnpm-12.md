# pnpm 12.30.1

## Before

- The repo pinned pnpm `10.28.0` and allowed any pnpm 10.
- pnpm settings lived in `package.json#pnpm` and `.npmrc`.
- Build scripts were allowed through `onlyBuiltDependencies`.
- The Dockerfile used Node 20.
- The sandbox drive cache set only `npm_config_*` paths.

## After

- `packageManager` is `pnpm@12.30.1` and `engines.pnpm` is `>=12 <13`.
- Overrides, patches, package extensions and peer rules are in `pnpm-workspace.yaml`.
- `allowBuilds` replaces `onlyBuiltDependencies`.
- `strictDepBuilds: false` keeps the old allowlist behaviour: unapproved build scripts are skipped and the install does not fail.
- `preferOffline` replaces `prefer-offline` in `.npmrc`.
- The Dockerfile uses Node 22, which pnpm 12 requires.
- The drive cache sets both `npm_config_*` and `pnpm_config_*` paths.

## Vercel deploy

### Before

- Cached `node_modules` from pnpm 10 linked against `store/v10`, so pnpm 12 (`store/v11`) failed with `ERR_PNPM_UNEXPECTED_STORE`.

### After

- `installCommand` clears `node_modules` only when `node_modules/.modules.yaml` still references `store/v10`, then runs bare `pnpm install` (Vercel already selects pnpm 12).
- The production Convex deploy continues to use `pnpm exec convex deploy -y`.
