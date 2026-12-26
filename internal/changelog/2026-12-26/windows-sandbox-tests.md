# Run sandbox tests on Windows with WSL

## Before
- The Windows backend suite failed 38 tests that depend on Linux paths, shell commands or process handling. It skipped another 21.

## After
- `pnpm test` runs the web, backend and script suites together. On Windows, Linux integration tests run in WSL while the remaining backend files run natively.
- The preview relaunch test checks when the new process is alive. It no longer starts external sleep commands or waits a fixed second after each launch.
- The retry tests assert the delays requested by Octokit. The sandbox test advances its clock through the entire three-second polling window.
- Session restore tests use a temporary home directory so each login shell avoids loading personal startup scripts.
- A change confined to backend test commands no longer triggers an Android build.

## Research
- On the same checkout, the eight affected files ran 64 tests in 25.94 seconds in WSL. Git Bash took 258.43 seconds and failed 38.

## Decisions
- Keep real Git repositories, shell commands, file locks and process IDs. Keep the existing test assertions and timeouts.
- Run the slow preview and readiness files early. Load the sandbox module before starting the simulated clock.
