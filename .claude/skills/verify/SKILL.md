---
name: verify
description: "Run Eva's repo checks and prove UI changes in the real app before marking work ready. Use when finishing a feature, before /ship, or when asked to verify."
---

# Verify Eva

Prove the change in the real app. A passing typecheck is not proof.

`CLAUDE.md` says not to run dev, lint or build unless the user asks. A request to verify counts as asking. Otherwise, ask first.

Run all commands from the repository root.

## 1. Checks

Always:

```bash
pnpm lint          # oxlint
pnpm typecheck     # @eva/web, @eva/backend, @eva/mobile
pnpm test          # web and backend bun tests, then script tests
```

`pnpm test` does not run mobile tests. For mobile changes:

```bash
pnpm --filter @eva/mobile test
```

For a faster loop, scope tests with `pnpm --filter @eva/web test` or `pnpm --filter @eva/backend test`. On PRs, CI narrows tests with `scripts/test-affected.sh`.

When the change touches the interface or React:

```bash
pnpm design:check
node scripts/compiler-check.mjs
node scripts/check-scroll-fade-motion.mjs
```

The CI `check` job also runs these. Run each one that covers your change:

| Command | Covers |
| --- | --- |
| `pnpm deadcode` | Unused files, exports and dependencies |
| `node scripts/check-no-comments-exemptions.mjs` | The comment-rule allowlist |
| `node scripts/check-schema-narrowing.mjs --test` | The schema gate's own tests |
| `node scripts/check-schema-narrowing.mjs` | Removed schema fields, tables or union members |
| `node scripts/check-shared-backend.mjs` | Phone calls to functions the web never calls |
| `bun scripts/check-eva-info-links.ts` | Page links in the `eva-info` guide |

Never run `convex codegen`. It uploads to the linked deployment.

Build only when bundling is at risk. CI's `check` job does not build the web app.

```bash
pnpm build   # same as pnpm --filter @eva/web build
```

A real build needs `VITE_CLERK_PUBLISHABLE_KEY` and `VITE_CONVEX_URL`. The CI benchmark job uses sample values from `.github/workflows/ci.yml`.

## 2. Launch

```bash
pnpm dev
```

It serves `http://localhost:5173`. It is ready when Vite prints the local URL. Use the printed port if it differs. Run it in the background and stop only the process you started.

The web app needs `VITE_CONVEX_URL` and `VITE_CLERK_PUBLISHABLE_KEY` in `apps/web/.env.local`. Agent sign-in also needs `CLERK_SECRET_KEY` and `AGENT_CLERK_USER_ID`.

`pnpm dev` does not deploy the backend. If the change is in Convex, check which deployment the app points to. `pnpm convex` pushes functions to the linked development deployment, so ask before you run it.

## 3. Doctor

Before driving, confirm all of these:

- The server on the port is the one you started, from this checkout.
- `/` renders.
- `/?agent` leaves you signed in.

If sign-in fails, open `/api/auth/agent-login` and read the error. The route exists only on the dev server and accepts only local requests. If it cannot work, say that signed-in behaviour is unverified.

## 4. Drive

Use the `agent-browser` skill.

```bash
agent-browser open "http://localhost:5173/?agent"
agent-browser snapshot -i
```

Then exercise the changed surface as a user would. Take a new snapshot after each navigation. [`features/README.md`](./features/README.md) lists surfaces and how to reach them.

To check the signed-out page, use a separate browser session:

```bash
agent-browser --session signed-out open http://localhost:5173/
```

The repository has no `e2e.config.ts`. Do not invent Playwright scripts. Use the `e2e` skill only if a config is added.

## 5. Evidence

```bash
agent-browser screenshot
agent-browser console
agent-browser errors
```

Capture the action and the resulting state. Check side effects, such as a saved setting after reload. State where the screenshots are.

## Checklist before ready

- Signed-out `/` is dark under both OS light and dark. Ultra Silk shows only with `VITE_NEW_LANDING=true`.
- Visiting `/` does not change the saved theme.
- Signed-in theme switching works: light, dark, neutral and system.
- Interface changes look right at a mobile viewport.
- The exercised path has no unexpected console errors.
- Interface changes have a screenshot.
- Anything not run or not checked is named in the report.

## Cleanup

Close the browser sessions and stop the dev server you started. Keep the screenshots.

## Maintenance

Apply `/principle-prove-it-works` before you report done. Run `/maintain-verification-skill` to keep this skill and its feature map accurate.
