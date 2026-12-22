# Platform prompts: remove Eva-repo assumptions

- The typecheck step skips itself and exits 0 when the app directory has no `tsconfig.json`.
- Task, session and automation prompts name no build tool, install command, framework folder, client route or CLAUDE.md-only rule.
- Prompts read the checkout path from `PRIMARY_REPO_DIR`, and the session branch rule names the base branch only.
