# Faster first reply in new sessions

- The agent starts the first turn once the branch is checked out. The dependency reinstall (6–10 s when the lockfile changed since the snapshot) now runs alongside the turn, not before it.
- Sandbox setup runs the drive cache mount with the swap, jq and git config steps, and resets the snapshot worktree while it installs the git credential helper.
