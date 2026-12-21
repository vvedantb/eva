# Sandbox and preview security

Preview grants expire after one minute and proxy sessions last one hour. The desktop WebSocket shares the bootstrap grant. Other previews track redemption in the running proxy. WebMCP binds messages to the iframe origin.

New session daemons renew 15-minute Convex access tokens against the current session and repository permissions. Git credentials are scoped to the requested repository. Runtime environment files and Git helper secrets use tmpfs. A restored sandbox reloads these from EVA.

The daily sandbox audit checks Vercel retention and network configuration. To stage egress enforcement, set the Convex variable `EVA_SANDBOX_EGRESS` to a JSON object mapping repo IDs to arrays of extra hostnames. An empty array enables the baseline. A `"*"` entry applies to every repo. Test dependency installation, AI providers and project APIs before broad rollout. New, forked and resumed sandboxes pick up the configured rules. Removing a setting leaves previously applied provider policies in place.

Existing snapshots can still hold old data until replaced. Review and rotate any secrets previously stored in them before sharing or restoring an old snapshot.
