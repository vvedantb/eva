# Lint catches unhandled promises

## Before

- Nothing in lint or CI flagged a promise with no failure handling. On web, a failed save of a task's status, priority, project, base branch or description, of a project field, or of the snapshot schedule showed nothing.
- `tsrs` was on `7.1.0-beta.tsrs2`, which cannot run type-aware rules with oxlint 1.99.
- Husky and lint-staged were installed with every hook commented out.

## After

- `.oxlintrc.json` sets `typeAware` and `typescript/no-floating-promises: error`. `node:test` `test()` and `bun:test` `mock.module()` are allowed as safe calls, so the rule also covers tests.
- The web saves above show an error toast, with the phone app's wording where it had one.
- `tsrs` is on 7.1.0. Expired Vite release-soak exemptions are gone.
- Husky, lint-staged and `strip-cursor-commit-attribution.mjs` are removed. `/preflight` stays.

## Research

- 190 findings at the start, none in `packages/backend/convex`.
- The web bundle carries several versions of small Radix helpers, but one Dialog. Aligning them saved 158 bytes gzip over the whole app.

## Decisions

- The other 15 type-aware rules that had findings are off. They were outside this change.
- No Radix or dayjs override: the saving is too small, and the Radix one would downgrade `radix-ui`.
