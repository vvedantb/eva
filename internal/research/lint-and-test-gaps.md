# Lint and test gaps from past fixes

Date: 17 December 2026
Scope: the last 400 commits on main, from #1674 (30 November 2026) to #2068 (17 December 2026). I also read the main-branch CI history, `internal/retrospective-learning-curves.md`, `internal/review-findings-pr639-pr641.md`, `internal/incident-pnpm-v11-snapshot-build-failure.md` and `internal/changelog/`.
Status: research only. This report adds no lint and no test.

## Method

1. Listed fix, revert, crash, freeze and "Fix main Check" commits. Read the diff and the changelog note behind each one.
2. Read the guards that exist now: `.oxlintrc.json`, `scripts/oxlint/eva-plugin.mjs`, `scripts/check-*.mjs`, `scripts/design-check.mjs`, `scripts/compiler-check.mjs`, `packages/backend/tests/properties/` (#1741), `.github/workflows/ci.yml` and `CLAUDE.md`.
3. Pulled the GitHub Actions history for `ci.yml` on main (`gh run list`, read on 17 December 2026).
4. Grouped the fixes by root cause. Skipped one-off bugs.

## Main finding

Most repair work on main is not a missing rule. It is code that reaches main with a red Check.

- 14 of the 400 commits only repair lint or design-check on main (for example #1709, #1718, #1721, #1726, #1993, #2005, e325e881c, 900e041e7, f9c8a2b75, f8c43700e, 93b01c4b9, bc5244fcb, e8c7dea25, 298f1cad2).
- #2002 and #2004 merged with `check / Check` at FAILURE. The Eva bot merged both. #2005 then fixed main.
- 63 of the last 400 first-parent commits on main have no PR number. These are direct pushes, so the PR gate never ran on them. The husky hooks are off (`.husky/pre-commit`, `.husky/pre-push`).
- The last 200 failed CI runs on main ran from 12 November to 17 December 2026. Check failed in 142 of them. In those 142 runs, `pnpm lint` failed 97 times and `node scripts/design-check.mjs` failed 75 times. Tests failed 9 times and typecheck 3 times.
- In a sample of 32 runs with a lint failure, 24 had a `vvedantb/no-comments` error. That rule has an autofix (`pnpm no-comments`).

Inference: the rules work. The gate around them leaks. I could not read the branch protection settings (the API returned 403 to this token), so confirm the current setting before you change it.

## Table

| Root cause | Example fixes | Guard type | Effort | Priority |
| --- | --- | --- | --- | --- |
| Red Check merges or direct pushes put lint and design-check failures on main | #2002, #2004 then #2005; #1784 and #1785 then 900e041e7 and e325e881c; #1709, #1718, #1721, #1726, #1993 | Gate: make `check / Check` a required status check with no bypass for the Eva app; the Eva "merge after CI" step refuses a red Check | S | P1 |
| Agents commit code comments that `no-comments` bans (about 75% of sampled lint failures) | #1718, #1726, #2005, 93b01c4b9, bc5244fcb | Autofix in the commit path: run `pnpm no-comments` on staged files before an agent commit (Eva turn-end publish, or a lint-staged hook that only autofixes) | S | P2 |
| Route loader awaits a network read; hover preload runs it on every card | 25a459c51 (freeze after #1952) | New lint `eva/no-async-route-loader`: no `async` or `await` in `loader` or `beforeLoad` under `apps/web/src/routes`. Zero matches today | S | P2 |
| Check-then-insert race creates duplicate projects | #2044 (prod cleanup of projects #16 to #20 needed) | New convex-test: two spawns from one standalone session give one project. #2044 shipped no test | S | P2 |
| Project task tab logic spread over a hook | #1813, #1814, #1991 | Test: move the tab transitions from `useProjectTaskTabs.tsx` into the pure `projectSandboxTabs.ts` reducer, then extend `projectSandboxTabs.test.ts` with a transition table | M | P3 |
| Counts disagree with the rows they count ("Needs you", pending question twice) | #1771, #1809, #2058 | Property test in `projectStatus.property.test.ts`: the "Needs you" count equals the number of rows that show a reason | S | P3 |
| Web and phone drift apart | #1692, #1797, #1855, #1856, #2050 | Partly covered: `check-shared-backend.mjs` covers Convex calls only. Optional CI warning when a PR changes `apps/web/src/**/*.tsx` but not `apps/mobile` and the PR body has no "Phone: n/a" line | M | P4 |
| Convex import cycle | 0bfa6d350 (one case) | Not worth a guard now. If it repeats, measure oxlint `import/no-cycle` on `packages/backend/convex` and enable it if it adds under 2 s | S | P4 |
| Context hook throws outside its provider | #1830 | Not lint-able: the provider tree is a runtime fact. Better fix: let `SharedLayoutNavSurface` render without the slide when it has no parent | S | P4 |
| CI YAML syntax error | fa073b807 | Optional `actionlint` in Check. One case only | S | P4 |
| Layout fill and scroll regressions | cddd26099, 38b483ba0, 90813a770, 5acd18e39, ef3b7402a | Not worth guarding: visual, no common syntax. A screenshot suite costs more than the bugs | - | - |
| Stale-deploy reload stuck on a blank page | 6a0559fb0, 121cb3986, 1c90f233e | Moved to `@vvedantb/ui/vite` (5ffa6153c). Test belongs in that package, not here | - | - |
| Prompt and CLAUDE.md wording | #1884, #1886, #1935, #1936 | Not worth guarding: prose, not code | - | - |
| `redirect({ href })` hover-preload loop | #1955 | Covered: `eva/no-href-redirect` | - | - |
| `Linking.openURL` called unbound on the phone | #1828 | Covered: `no-restricted-properties` on `Linking.openURL` | - | - |
| Hermes lacks ES2023 methods | phone Sessions crash | Covered: `no-restricted-properties` and `no-restricted-globals` for mobile and shared | - | - |
| Token redaction gaps | #1743, #1913 | Covered: `redactSecrets.property.test.ts`, `redactSecrets.test.ts`, `repoConnectors.test.ts`. Optional: add `%3A` and `%22` to `separatorArb` so the property test checks every token kind after a URL escape | S | P4 |
| Experimental flags dropped | #1713 | Covered: tsc fails on an unlisted flag | - | - |
| Dead code left behind | #1696 | Covered: knip in Check (#1921) | - | - |
| Stale async writes and lifecycles | #1902, #1904, #1907, #1946, #1947 | Covered: each fix shipped a test (`branchPublish.test.ts`, `repoConnectors.test.ts`, `envRequestLifecycle.test.ts`, `snapshotPublication.test.ts`) | - | - |
| Monorepo app named like a repo section | #1744, #1767 | Covered: `repoUrl.property.test.ts` | - | - |

Effort: S is under half a day. M is one to two days.

## Top 5 to build first

1. Require `check / Check` before every merge to main, with no bypass for the Eva app. Make the Eva "merge after CI" step stop on a red Check. This removes the cause of 14 repair commits in 17 days.
2. Autofix `no-comments` before an agent commits. It is the most common lint failure, and the fix is already automatic. Note: `CLAUDE.md` prefers `/preflight` over husky gates, so the owner must choose between an Eva publish step and a lint-staged hook.
3. Add the lint `eva/no-async-route-loader` to `scripts/oxlint/eva-plugin.mjs`. Hover preload runs every loader, so an awaited read freezes the page. The rule has zero violations today.
4. Add a convex-test for concurrent spawns from one standalone session: they must join one project. #2044 needed a prod data fix and has no test.
5. Move project task tab transitions into a pure reducer and test it with a transition table. Add a property test that the "Needs you" count equals the rows that show a reason. Three tab fixes and three count fixes landed in 17 days.

## Open questions

- Branch protection: is `check / Check` already required, and does the Eva app have bypass rights? The API returned 403, so this report could not check.
- Direct pushes: should owner pushes to main also wait for Check, or is the PR gate enough once item 1 is in place?
