# Project coordinator never runs the app in its own sandbox

- Coordinator prompts drop the session dev-server, preview-link and dev-command lines; they point at the project preview tools instead (`runsServices` from `sessionSandboxProfile`).
- `start_dev_server`, `restart_background_commands` and `rerun_startup_commands` are hidden from coordinators and refuse a project target (`resolveServiceChat`).
- Coordinator sandboxes publish only the editor and desktop ports (`SessionSandboxProfile.ports`), so a server started by hand is unreachable; `previewUrl` no longer re-publishes the app port on such a sandbox.
- `get_dev_server_logs` on a project reads the project preview sandbox's Console (`resolveAppChat`), not the coordinator's.
- Cause: project #5's coordinator ran `pnpm eproc:dev` on its 2 vCPU / 4 GB box after a message asked it to call `start_dev_server`.
