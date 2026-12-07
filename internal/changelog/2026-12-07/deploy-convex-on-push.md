# Pushes to main deploy prod Convex

- CI job `deploy-convex` runs `convex deploy` after Check passes on a push to main.
- It runs only when the push changes `packages/backend/convex`, `callback-src`, `convex.json`, the backend `package.json` or `packages/shared` (tests and docs excluded).
- One deploy at a time (`convex-prod` group). The key is the `CONVEX_DEPLOY_KEY` repo secret.
- Run migrations by hand after the deploy; the job does not run them.
