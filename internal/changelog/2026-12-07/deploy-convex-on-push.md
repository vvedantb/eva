# Pushes to main deploy prod Convex

- CI job `deploy-convex` runs `convex deploy` after Check passes on a push to main.
- The tag `convex-prod` marks the commit prod runs. A push deploys when it changes backend paths since that tag (`packages/backend/convex`, `callback-src`, `convex.json`, the backend `package.json`, `packages/shared`; tests and docs excluded), so a push whose Check failed still deploys with the next green push.
- One deploy at a time (`convex-prod` group). A run whose commit is already in prod skips, so an older commit never replaces a newer one.
- The key is the `CONVEX_DEPLOY_KEY` repo secret. Run migrations by hand after the deploy; the job does not run them.
