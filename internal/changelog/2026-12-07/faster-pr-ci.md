# Faster PR CI: full clone, not blobless

- `check-schema-narrowing.mjs` and its test both run `git log -p` over `packages/backend/convex` history. In the blobless checkout, git fetched each old blob over the network, one at a time. Those two lines took 500 s on a PR and 800 s on a push to main. All other checks took about 95 s in total.
- `ci-app.yml` now checks out full history with blobs (no `filter: blob:none`), and the base-branch fallback fetch is not blobless either. The same history search takes about 1 s locally.
- No check is dropped or changed. The required status stays `CI / check / Check`.
- Pull requests now have a 120 s budget (`budget_seconds` in `ci.yml`). The job fails when setup plus Checks runs over it. Pushes to main have no budget.
- `check-apk-compat.sh` type-checks the APK with `tsrs`, as the phone app's own typecheck does, not `tsc`. Locally that step went from 48 s to 2 s, with the same backend error found. `tsc` also reported 6 errors inside `node_modules` that were not about the backend. The check runs first in Checks.
- `check-schema-narrowing.mjs` skips when no schema file or migration source changed against the merge base. Those files are its only input, so the result would match the base branch.
