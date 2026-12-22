# PR watch survives fields the GitHub App cannot read

- `watchCheck.ts` now uses GitHub's partial answer when the PR query returns `data` plus `errors` (octokit throws it as a `GraphqlResponseError`). Unreadable check items are skipped; state, head, mergeability and the other checks still count.
- Each partial read logs `[prWatch] partial read of <repo>#<n>, skipped <path>: <message>`, so the missing permission shows in Axiom.
- Found on evalucom/carepulse-ts #3151 and #3152 on 01 December 2026: every read hit 2 `Resource not accessible by integration` errors and the watch stopped after 15 minutes.
