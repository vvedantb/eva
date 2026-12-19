# Manager Ave works without access to the Ave repo, and its sandbox holds no repo secrets

## Before

- Ave's sandbox MCP token and daemon prewarm checked access to the Ave repo, so a user without that access got no Ave tools.
- An Ave sandbox booted like any session: it got the Ave repo's env vars (team and repo) and its snapshot.
- Main failed typecheck: `_logs/resolveProjectId.ts` (#2182) did not handle the `ave` owner (#2189).

## After

- `canUseSessionSandbox` (`_sessions/owner.ts`): repo access, or the user's own Ave session. Used by `sandboxGitCredentials.activeSessionAccess` and `getDaemonPrewarmData`.
- `SessionSandboxProfile.repoEnv` is false for Ave: the boot path skips the repo env vars and snapshot. Every resume path (`restoreRuntimeCredentials`, `tryResumeSandbox`) checks `_ave/session.isAveSandbox` and installs no repo env vars for an Ave sandbox.
- `resolveProjectId` returns no project for an Ave session.

## Decisions

- The Ave sandbox still clones the Ave repo read-only, so its code is readable from Ave. Pick a small dedicated repo as the Ave repo, with only the Vercel variables.
- The git credential helper still checks repo access, so Ave users without access cannot fetch more from the repo.
