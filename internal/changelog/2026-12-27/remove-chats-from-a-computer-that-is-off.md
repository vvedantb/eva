# A chat's files also go from a computer that was off

- When a computer was off at the moment that Eva removed a chat's container, the removal failed silently. Eva then forgot the container, so its disk space never came back.
- `deleteSandbox` now tries again each hour until the computer is back. It stops when the computer is removed from Eva, which cleans up all its chats anyway.
- `ComputerOfflineError` separates a computer that is off from one that was removed.
