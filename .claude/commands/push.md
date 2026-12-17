---
model: haiku
---

Commit only the changes already staged, then push to the remote. Never stage files yourself (no `git add` in any form), because the user chose what to stage.

Steps:

1. Run `pnpm check:changed`. If it edits files or exits non-zero, stop and tell the user: those edits are not staged.
2. Run `git diff --cached --stat` to review what's staged
3. If nothing is staged, stop and tell the user
4. Run `git log --oneline -5` to see recent commit message style
5. Write a commit message following the repo's convention (lowercase prefix like `feat:`, `fix:`, `refactor:`, etc.) — short title summarizing the WHY, not the WHAT
6. Commit using a HEREDOC for the message
7. Push to the remote with `git push`
8. Print the resulting commit hash
