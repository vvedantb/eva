---
name: preflight
description: >-
  Run repo health checks (typecheck, React
  Compiler bailouts, design-system drift, lint, tests). Use when the user says preflight, /preflight, run
  checks before push, or asks to typecheck the monorepo occasionally.
disable-model-invocation: true
---

# Preflight

Run from repo root. Fix failures before continuing; do not skip unless the user says so.

## Steps

1. **Typecheck** (web + backend + callback):

```bash
pnpm typecheck
```

2. **React Compiler bailouts**:

```bash
pnpm compiler:check
```

3. **Design-system drift**:

```bash
pnpm design:check
```

4. **Lint** (whole tree):

```bash
pnpm lint
```

5. **Preview toolbar palette** (only after a UI kit or token change; needs the web dev server and `agent-browser`, so CI skips it):

```bash
pnpm preview:theme
```

   It re-measures Eva's tokens and rewrites the direct-link toolbar palette, `themeFallback.generated.ts`. Commit the file if it changed.

6. **Tests** (web + backend `bun test`, script tests; CI runs the same command):

```bash
pnpm test
```

7. **Commit hygiene** (manual):
   - No `Co-authored-by: Cursor` / `Made-with: Cursor` in commit messages
   - No stray lone `@` line in the message (PowerShell here-string leak)

## Notes

- Do **not** run `convex codegen` as part of preflight (uploads to the linked deployment).
- Optional format pass on dirty files: `bun fmt <paths>`.
