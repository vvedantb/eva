# Keep the eva-info guide current

## Before

- The written text in `eva-info` had no check. A renamed page or changed feature left the guide wrong.

## After

- `tests/evaInfoLinks.test.ts` fails when the guide links to a page that is not in the web route tree. CI runs it on every pull request, because `--changed` cannot see a file read from disk.
- `CLAUDE.md` tells agents to update `evaInfo.ts` in the same PR as a user-facing change.
- A weekly automation in Eva, "Check the eva-info guide" (Mondays 07:00 UTC), compares the guide with the week's changelog and the code. It opens a PR only when the guide is wrong.

## Decisions

- The automation can edit code. Report-only runs get no eva MCP tools, so they cannot start a session or open a PR.
- Known limit: a user-made automation that can edit code must commit (`requireTaskCommit`), so a week with nothing to fix shows as a failed run.
