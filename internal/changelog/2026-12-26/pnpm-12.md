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

- The `apps/web` root directory hid the root `packageManager` field, so Vercel ran pnpm 10 for the install and the production Convex deploy.

### After

- `installCommand` pins `pnpm@12.30.1` through `npx`.
- The production Convex deploy runs the workspace `convex` binary in `packages/backend`, not global pnpm.
