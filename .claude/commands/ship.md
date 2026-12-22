---
model: haiku
---

Stage relevant files, commit, and push to remote.

1. Run the `/changelog` step first: review this session's changes and, only if they amount to a medium-to-large change or feature (skip quick fixes and bug fixes), add an entry file `internal/changelog/<YYYY-MM-DD>/<slug>.md` (today's date folder; create it if missing) per the `/changelog` rules. Stage this edit with the code in step 5.
2. Run `git status -u` and `git log --oneline -5` in parallel
3. Run `pnpm check:changed` before staging. It removes new comments (no-comments autofix) and runs design-check on files changed against origin/main. If it exits non-zero, fix the report, then continue.
4. Identify session-related files, excluding pre-existing dirty files
5. Stage with `git add` using specific paths (never `git add -A` or `.`)
6. Write commit message following repo convention (lowercase prefix: feat/fix/refactor) — summarize WHY, not WHAT
7. Commit with HEREDOC, then `git push`
8. Print commit hash and summary
