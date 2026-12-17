# Catch no-comments and design-check before push

- Add `pnpm check:changed`. It autofixes the no-comments rule on files changed against origin/main and runs design-check. It takes about 1 s.
- The `/commit`, `/ship` and `/push` commands run it first, so agents fix comment and design drift before CI sees it.
- Husky gates stay off. The check runs from the agent commands, not a git hook.
