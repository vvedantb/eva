# Agent37 returns long command output whole

## Before

- Agent37 cuts the output of a command at about 512 KB. Eva took the cut output as complete.

## After

- Eva keeps the output in a file in the sandbox and reads a long one in parts. If a part is missing, the command fails with a clear error.
- `scripts/sandbox-contract/run.ts` checks 3 MB of output on every provider.
