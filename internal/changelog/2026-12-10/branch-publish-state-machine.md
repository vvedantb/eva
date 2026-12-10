# One branch-publish rule for both publishers

- The turn-end push and the workflow publish now share `planBranchPublish` (`@eva/shared/branchPublish`): chat branch, side branch, detached or other.
- The turn-end push no longer pushes another chat's `eva/` branch.
- On a detached HEAD, the turn-end push switches back to the chat branch and carries uncommitted work when git allows, so a VM death loses less.
- `eva.chatBranch` git config is written each turn so the callback knows the chat branch.
