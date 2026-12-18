# Claude Code auto memory off in sandboxes

- Claude Code runs started by the callback set `CLAUDE_CODE_DISABLE_AUTO_MEMORY=1`. This removes the auto-memory section from the system prompt (about 670 tokens per call, token audit doc 45, rank 9). Source: https://code.claude.com/docs/en/memory (read 18 Dec 2026).
- Nothing in the platform reads Claude Code auto memory. The repo memory feature uses `.eva/memory/` in the repo and is unchanged.
- `ReportFindings` stays enabled: the built-in `/code-review` skill reports through it.
