# Agent starts sooner after a sandbox resume

- When a message wakes a stopped sandbox, the resume step now boots the agent itself, as soon as the turn is staged. Before, a separately scheduled action did this, and it often lost 3–4 s to a cold start.
- The staged turn carries its launch settings (`pendingTurn.daemonLaunch`), so both launch paths use the same settings. The scheduled launch stays as a fallback; the launch lease stops a double boot.
