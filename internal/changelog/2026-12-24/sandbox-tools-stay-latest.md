# Sandbox tools stay on the latest version

## Before

- A snapshot build installed Chrome, `gh`, `rg`, `fd`, `git-lfs` and `code-server` only when they were missing. Builds start from the previous image, so an old copy stayed forever.
- `agent-browser` updated only when Claude Code, the Agent SDK, Codex or the Cursor SDK was out of date.

## After

- Each build compares the installed version with the latest release and updates it (`latestReleaseTools.ts`, `eva_pkg_ensure_latest_chrome`). `agent-browser` and the Convex CLI install `@latest`.
- If a lookup or download fails, the build keeps the copy it has and logs `SEEDRUN-WARN`. It fails only when the tool is missing.
- The image for people's own computers gets the same SDKs and code-server 4.151.0, because both read `agentTools.ts`.
- SDK pins: Claude Agent SDK 0.3.357, Cursor SDK 1.6.0, OpenCode 1.19.6.
- `bump-claude-pins.mjs` no longer edits a test constant that does not exist.

## Decisions

- Agent SDKs stay pinned, because the runner is written against exact versions.
- Cursor SDK 1.6.0, not 1.7.0: 1.7.0 was inside the 7-day `minimumReleaseAge`.
- Desktop start keeps the install-if-missing Chrome path, so it stays fast.

## Follow-ups

- Supabase CLI 3 needs its own test.
- The Codex SDK is still on 0.146.0.
