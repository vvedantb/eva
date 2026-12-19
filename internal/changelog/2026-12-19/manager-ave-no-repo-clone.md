# Manager Ave's sandbox holds no repo

## Before

- An Ave sandbox cloned the Ave repo read-only and got a read-only `GITHUB_TOKEN` for it, so any Ave user could read that repo's code (now `vvedantb/eva`).

## After

- `SessionSandboxProfile.holdsRepo` (was `repoEnv`) is false for Ave. Its sandbox gets an empty local git workspace (`initEmptyWorkspace` in `_sandbox_runtime/git.ts`): one empty commit, no remote.
- New `SandboxGitAccess` kind `none`: no clone, no `GITHUB_TOKEN`, no git credential helper, no ref sync at boot.
- On resume (`restoreRuntimeCredentials`, `tryResumeSandbox`), an Ave sandbox gets only the Claude auth key: no `REPO_ID`, no credential helper.
- Without `REPO_ID`, the sandbox runner skips GitHub token refresh and usage-limit reporting for Ave.
- Ave no longer loads the Ave repo's `CLAUDE.md` or `.eva/mcp.json`.

## Decisions

- An empty local repo instead of no repo: branch checkout, turn checkpoints and the read-only turn end keep working unchanged. Fetches fail on the missing `origin`, and the code already catches that.
