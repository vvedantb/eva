# Smaller database reads during snapshot builds

- Long builds check progress in batches so each poll reads a shorter history. Polling intervals and retry limits stay the same.
- Computers skip checks for settled snapshots when the owner's current access list covers every repository.
- Snapshot preparation reads setup commands together and loads only the provider credentials needed to operate an existing sandbox.
- Repository discovery for MCP tools and hosted artifacts checks for environment keys while listing the repositories a person can access.
- The sandbox cleanup and policy checks load visible apps in small batches and reuse shared team settings within each batch.
- Ordinary computer heartbeats update a small usage report without waking the command inbox. Computers still receive an update reminder on each heartbeat while an update is pending.
