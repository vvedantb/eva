# Whole-repo comment sweep; no file is exempt from no-comments

- Deleted about 5,300 comments (about 19,800 lines) across web, mobile, shared, backend and scripts. Kept: tool and lint directives, license and generated headers, contract docs on public Convex functions, and notes on vendor or platform behaviour we cannot change.
- The last 6 files exempt from `vvedantb/no-comments` are clean, and their override is gone. `scripts/check-no-comments-exemptions.mjs` now fails CI if any override sets the rule to `off` or `warn`.
- Lint suppressions whose rule still fires (mostly `no-effect/*` on about 50 effects) stay as bare directives, with no reason text. They are open refactors, not fixed.
