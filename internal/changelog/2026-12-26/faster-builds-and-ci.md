# Faster builds and CI checks

## Before
- The scale test opened a chat immediately after inserting 100,000 messages. The clock allowance treated the entire history as live updates.
- Each web build opened 6,092 icon files. Script tests launched the package manager separately for each group.

## After
- Each transcript sample opens the same history and checks the page length and newest message. All 10,000 tasks and 100,000 messages remain.
- The web build reads one icon bundle and checks every expected name. Compiler checks reuse clean files until their inputs change.
- Node runs the script tests together. Changes confined to mobile test commands no longer trigger an APK release.

## Research
- On Windows, the scale test took 8.70 seconds, down from 74.43 seconds. This measures a stable history page across samples.
- The median web build fell from 15.05 to 11.30 seconds over three warm runs. All 943 output files matched byte for byte.

## Decisions
- Keep the schema gate on full history. Only the test job on main uses a shallow checkout.
- Reuse the dependency install for the base benchmark when package manifests, lockfile, patches and pnpm settings match.
