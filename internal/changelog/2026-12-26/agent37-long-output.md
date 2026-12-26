# Agent37 returns long command output whole

## Before

- Agent37 cuts the output of a command at about 512 KB. Eva took the cut output as complete.

## After

- Eva keeps the output in the sandbox's memory, up to 20 MB, and reads a long one in parts. If a part is missing, the command fails with a clear error.
- `scripts/sandbox-contract/run.ts` checks 3 MB of output on every provider, and a command on a full disk.
