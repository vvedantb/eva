---
model: haiku
---

Commit only the changes already staged, then push to the remote. Never stage files yourself (no `git add` in any form), because the user chose what to stage.

Steps:

1. Run `git diff --cached --stat` to review what's staged
2. If nothing is staged, stop and tell the user
3. Run `git log --oneline -5` to see recent commit message style
4. Write a commit message following the repo's convention (lowercase prefix like `feat:`, `fix:`, `refactor:`, etc.) — short title summarizing the WHY, not the WHAT
5. Commit using a HEREDOC for the message
6. Push to the remote with `git push`
7. Print the resulting commit hash
